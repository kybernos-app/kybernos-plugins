// A production belongs to one workspace, session and working folder. The chat
// never supplies a storage path, an approval boolean or a price. Journal entries
// are write-once: a crash after a claim is *uncertain*, never a cue to rebill.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, writeFileSync, lstatSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { check } from '../core/model.mjs'
import { dshHome } from '../session-guard.mjs'
import { checkFilmEncoders } from '../render.mjs'
import { assemble, change, checkSources, describe, deliver, inspectSources } from './studio.mjs'

export const hash = data => createHash('sha256').update(data).digest('hex')
const text = (s, max) => {
  check(typeof s === 'string' && s.trim() && s.length <= max && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(s), 'invalid_script')
  return s.trim()
}
const time = (n, min, max) => {
  check(Number.isFinite(n) && n >= min && n <= max, 'invalid_time')
  return n
}
const filmId = id => { check(typeof id === 'string' && /^[a-f0-9]{32}$/.test(id), 'invalid_film'); return id }
const token = () => randomUUID().replaceAll('-', '')
const question = (fr, en) => ({ fr, en })
const fileRef = s => {
  check(typeof s === 'string' && s.length <= 512 && !/[\x00-\x1f\\:]/.test(s) && !s.split('/').some(v => !v || v.startsWith('.')) && /\.(mp4|webm|mov|mp3|wav|m4a|ogg|png|jpe?g|webp)$/i.test(s), 'invalid_media_path')
  return s
}
function price (unit, seconds) {
  check(typeof unit === 'string' && /^\d{1,6}(?:\.\d{1,9})?$/.test(unit), 'price_unavailable')
  const [whole, fraction = ''] = unit.split('.')
  const n = (BigInt(whole + fraction.padEnd(9, '0')) * BigInt(seconds)).toString().padStart(10, '0')
  return n.slice(0, -9) + '.' + n.slice(-9).replace(/0+$/, '').padEnd(2, '0')
}
export function sourcePath (cwd, ref) {
  const path = resolve(cwd, fileRef(ref))
  check(realpathSync(path) === path && !relative(cwd, path).startsWith('..') && lstatSync(path).isFile(), 'unsafe_media_path')
  return path
}
function directory (parent, name) {
  const dir = join(parent, name)
  try { mkdirSync(dir, { mode: 0o700 }) } catch (e) { if (e.code !== 'EEXIST') throw e }
  check(lstatSync(dir).isDirectory() && realpathSync(dir) === dir, 'unsafe_directory')
  return dir
}
function journal (dir) {
  return {
    get (key) {
      try { return JSON.parse(readFileSync(join(dir, key + '.json'), 'utf8')) } catch (e) {
        if (e.code === 'ENOENT') return null
        check(false, 'journal_unavailable')
      }
    },
    put (key, value) {
      try { writeFileSync(join(dir, key + '.json'), JSON.stringify(value), { flag: 'wx', mode: 0o600, flush: true }) } catch (e) {
        check(false, e.code === 'EEXIST' ? 'already_claimed' : 'journal_unavailable')
      }
    }
  }
}
async function script (input, prices, id) {
  const brief = text(input.brief, 1500), title = text(input.title, 140), story = text(input.story, 3000), style = text(input.style, 600)
  const aspect = input.aspect ?? '16:9', mood = input.mood ?? 'calm'
  check(['16:9', '9:16', '1:1'].includes(aspect) && ['calm', 'suspense', 'bright', 'none'].includes(mood), 'invalid_style')
  check(Array.isArray(input.shots) && input.shots.length >= 1 && input.shots.length <= 24, 'invalid_shots')
  let generated = 0, frames = 0
  const shots = input.shots.map((s, i) => {
    const action = text(s?.action, 2500), frame = frames
    frames += Math.max(3, Math.round(time(s.seconds, 0.1, 120) * 24))
    if (s.file !== undefined) {
      const file = fileRef(s.file)
      check(!/\.(mp3|wav|m4a|ogg)$/i.test(file), 'picture_required')
      return { action, frame, frames: frames - frame, file, offset: time(s.offset ?? 0, 0, 86400), keepSound: s.keepSound !== false }
    }
    check(Number.isInteger(s.seconds) && s.seconds <= 10 && !s.offset, 'invalid_generation_length')
    generated += s.seconds
    return { action, frame, frames: frames - frame, keepSound: s.keepSound !== false, request: {
      prompt: style + '. ' + action, seconds: s.seconds, aspect_ratio: aspect, folder: 'studio-film-' + id,
      name: 'shot' + (i + 1), studio_shot: id + '-' + i
    } }
  })
  check(frames <= 120 * 24, 'film_too_long')
  const audio = input.audio ?? []
  check(Array.isArray(audio) && audio.length <= 24, 'invalid_audio')
  const tracks = audio.map(a => {
    check(['voice', 'music', 'effect'].includes(a?.role), 'invalid_audio')
    const file = fileRef(a.file)
    check(/\.(mp3|wav|m4a|ogg)$/i.test(file), 'audio_required')
    return { file, role: a.role, at: time(a.at ?? 0, 0, frames / 24 - 0.001), gain: time(a.gain ?? 1, 0, 4) }
  })
  let quote = null
  if (generated) {
    const available = await prices()
    const selected = available.find(m => !input.model || m.id === input.model)
    check(selected, 'price_unavailable')
    quote = { model: text(selected.id, 120), unit: selected.usd, seconds: generated, usd: price(selected.usd, generated) }
    for (const s of shots) if (s.request) s.request.model = quote.model
  }
  return { id, title, brief, story, style, mood, aspect, frames, shots, tracks, quote }
}

export function production ({ host, jobs, home = dshHome(), cwdOf, now = Date.now, quoteApi = () => globalThis[Symbol.for('kybernos.filmQuote')] }) {
  const live = new Set()
  async function context (exec, id, create = false) {
    const session = exec?.agent?.session?.id ?? exec?.agent?.id, scope = host.scope()
    check(typeof session === 'string' && session && !exec.signal?.aborted, 'invalid_session')
    const wd = await cwdOf(exec)
    check(typeof wd === 'string' && isAbsolute(wd), 'no_working_folder')
    const cwd = realpathSync(wd)
    const currentMission = () => {
      const location = quoteApi()?.mission?.(exec)
      if (process.env.KYBERNOS_COMPUTER_ID || process.env.KYBERNOS_MISSIONS_DIR) return location ?? false
      return location ?? null
    }
    const mission = currentMission()
    check(mission === null || (typeof mission === 'string' && isAbsolute(mission) && realpathSync(mission) === mission), 'mission_unavailable')
    const store = join(home, 'kybernos', 'studio', scope, 'films')
    const root = join(store, hash(JSON.stringify([session, cwd, mission])))
    const dir = join(root, filmId(id))
    if (create) mkdirSync(dir, { recursive: true, mode: 0o700 })
    const log = journal(dir), plan = create ? null : log.get('plan')
    check(create || plan?.id === id, 'film_not_found_in_chat')
    const guard = () => check(host.scope() === scope && !exec.signal?.aborted && currentMission() === mission, 'workspace_changed')
    guard()
    return { cwd, log, plan, id, scope, host, jobs, guard, signal: exec.signal, mission,
      mounted: mission && journal(directory(store, 'finished')),
      folder: () => directory(cwd, 'studio-film-' + id),
      output: () => mission ? directory(mission, 'out') : directory(cwd, 'studio-film-' + id),
      source: (ref, generated = false) => sourcePath(mission && !generated ? directory(mission, 'in') : cwd, ref),
      ask: text => quoteApi()?.ask?.(exec, text) }
  }
  const prices = async () => {
    const api = quoteApi()
    check(api?.prices, 'catalogue_unavailable')
    return api.prices()
  }
  function progress ({ plan, log }) {
    const missing = plan.shots.findIndex((s, i) => s.request && !log.get('shot-' + i))
    if (missing < 0) return { stage: 'assemble' }
    if (log.get('claim-' + missing)) return { stage: 'uncertain', shot: missing + 1, stop: 'Check the provider and file. Never retry this generation.' }
    if (log.get('decision')?.allowed !== true) return { stage: log.get('asked') ? 'not_approved' : 'authorize' }
    if (log.get('decision').until <= now()) return { stage: 'expired' }
    return { stage: 'create_video', shot: missing + 1, args: plan.shots[missing].request }
  }
  async function claim (exec, ref, shot) {
    check(typeof ref === 'string' && /^[0-9a-f]{32}-\d{1,2}$/.test(ref), 'invalid_shot')
    const [id, index] = ref.split('-'), c = await context(exec, id)
    const { plan, log, guard } = c, { args } = progress(c)
    check(args && args.studio_shot === ref && shot.unit === plan.quote.unit && shot.model === args.model &&
      shot.prompt === args.prompt && shot.duration === args.seconds && shot.aspect_ratio === args.aspect_ratio &&
      shot.name === args.name && shot.folder === args.folder && realpathSync(shot.cwd) === c.cwd, 'shot_changed')
    checkSources(c)
    c.folder()
    guard()
    log.put('claim-' + index, { at: now() })
    const finish = async (file, bytes, billed) => {
      guard()
      check(billed === args.seconds, 'duration_changed')
      const ref = file.replaceAll('\\', '/')
      check(ref.startsWith(args.folder + '/'), 'invalid_media_path')
      // Do not advance to the next paid shot on a truncated provider result.
      const [{ version }] = await inspectSources(c, [{ ...plan.shots[index], file: ref }], true)
      guard()
      log.put('shot-' + index, { file: ref, version, sha256: hash(bytes), billed })
    }
    finish.checkFolder = () => { guard(); c.folder() }
    return finish
  }
  async function run (input, exec) {
    const action = input.action
    const id = action === 'plan' ? token() : filmId(input.film)
    const c = await context(exec, id, action === 'plan' || action === 'reopen')
    const { log, guard } = c
    if (action === 'reopen') {
      // A new cloud mission may only resume a finished edit, never a quote,
      // generation grant or raw source path. A handle alone is not consent.
      const saved = c.mounted?.get(id)
      check(saved && !log.get('plan'), 'film_not_found_in_chat')
      check(await c.ask(question(`Rouvrir le film terminé « ${saved.title} » dans cette mission pour le corriger et l’exporter ?`,
        `Reopen the completed film “${saved.title}” in this mission for editing and export?`)) === true, 'reopen_not_approved')
      guard()
      host.editor(saved.project, c.scope)
      log.put('mounted', saved.project)
      c.plan = { id, title: saved.title, quote: null, frames: saved.frames }
      log.put('plan', c.plan)
    }
    if (action === 'plan') {
      c.plan = await script(input, prices, id)
      for (const row of [...c.plan.shots, ...c.plan.tracks]) if (row.file) c.source(row.file)
      guard()
      log.put('plan', c.plan)
    }
    const { plan } = c
    const base = { film: id, title: plan.title, seconds: plan.frames / 24, quote: plan.quote }
    const project = log.get('mounted')
    if (project) {
      const state = host.editor(project, c.scope)
      if (action === 'status' || action === 'assemble' || action === 'reopen') return { ...base, stage: 'edit', ...describe(state) }
      check(input.rev === state.rev, 'stale_revision')
      if (action === 'export') return { ...base, ...await deliver(c, state, input.height ?? 720) }
      return { ...base, ...await change(c, state, input) }
    }
    const next = progress(c)
    if (action === 'plan' || action === 'status') return { ...base, ...next, story: plan.story, shots: plan.shots.map(s => s.action), mood: plan.mood }
    if (action === 'authorize') {
      check(next.stage === 'authorize', 'not_awaiting_approval')
      const q = plan.quote, current = await prices()
      check(current.some(m => m.id === q.model && m.usd === q.unit), 'price_changed')
      await checkFilmEncoders(c.signal)
      const inputs = await inspectSources(c, [...plan.shots, ...plan.tracks])
      checkSources(c, inputs)
      c.folder()
      guard()
      log.put('asked', { at: now() })
      const info = `${q.usd} USD · ${q.seconds} s · ${q.model} · ${plan.title}`
      const allowed = await c.ask(question(
        `Générer les plans vidéo pour ${info} ? Les descriptions de plans seront envoyées au fournisseur.`,
        `Generate the film shots for ${info}? Shot descriptions will go to the provider.`
      )) === true
      guard()
      log.put('decision', { allowed, inputs, until: now() + 3600000 })
      return { ...base, ...progress(c) }
    }
    check(action === 'assemble' && next.stage === 'assemble', 'not_ready')
    check(!live.has(id), 'studio_busy')
    live.add(id)
    try {
      const state = await assemble(c)
      guard()
      if (c.mounted && !c.mounted.get(id)) c.mounted.put(id, { project: state.project.id, title: plan.title, frames: plan.frames })
      log.put('mounted', state.project.id)
      return { ...base, stage: 'edit', ...describe(state) }
    } finally { live.delete(id) }
  }
  return { run, claim }
}
