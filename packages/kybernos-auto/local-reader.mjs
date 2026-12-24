// Auto Mode's request, read on this computer by a decision model of Ollama (`POST /v1/systemone`, Ollama 0.35.1 or later). It labels, it writes nothing.
//
// `d1:3b` (Liquid AI) is the only one used without being asked for: it is the one measured (2026-12-19, see the README). Another decision model works
// when the person picks it. The call never leaves this computer: a loopback address only, and never a model that Ollama runs in its cloud.
import { questionsDecision } from './routing.mjs'

export const LOCAL_READERS = ['d1:3b']
/** A warm reading takes about 0.6 s and loading the model 3 s, up to a minute on a busy computer: past this wait the reader set before takes over. */
export const LOCAL_WAIT_MS = 3500
const LOAD_MS = 60_000
const LIST_MS = 30_000
const PAUSE_MS = 10 * 60_000
/** Under this the words are not called private. On 44 invented texts not used to set it: 8 of the 14 private ones (the rules: 4), 1 wrong alarm in 30. */
export const PRIVATE_SURE = 0.8

/** Ollama's address: $OLLAMA_HOST when it is on this computer, else the default one. Never another machine: the request would go there. */
export const ollamaBase = (env = process.env) => {
  const raw = typeof env.OLLAMA_HOST === 'string' ? env.OLLAMA_HOST.trim() : ''
  const m = /^(?:http:\/\/)?(127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?\/?$/.exec(raw)
  return m === null ? 'http://127.0.0.1:11434' : 'http://' + m[1] + ':' + (m[2] || '11434')
}

/** A model that Ollama lists but runs on its own servers. */
export const remote = (m) => /[:-]cloud$/.test(String(m.name)) || (typeof m.remote_host === 'string' && m.remote_host !== '') || (typeof m.remote_model === 'string' && m.remote_model !== '')

const PRIVATE = {
  type: 'choice',
  instructions: 'Which personal fact about a named private person does the text reveal?',
  criteria: {
    none: 'None: an ordinary request, a question, a public figure, or a name alone',
    health: 'Illness, pregnancy, surgery, addiction of a named person',
    money: 'Salary, debts, benefits, bank account of a named person',
    justice: 'Conviction, lawsuit, divorce of a named person',
    work: 'Dismissal, sanction or evaluation of a named person',
    secret: 'A password, key or account number written in the text'
  }
}
/** What each of them is called in the app's own reading (detection-privee.mjs). */
const KINDS = { health: 'health', money: 'bank', justice: 'identity', work: 'identity', secret: 'password' }

/** The order is at one end of a long request: both are read, not the middle (a whole page would take 2 s). */
const ends = (t) => (t.length <= 1300 ? t : t.slice(0, 900) + '\n…\n' + t.slice(-400))

/** The body sent to Ollama: the questions of the cloud's decision models, plus the private data when asked. */
export const questionsFor = (model, text, questions = questionsDecision(), priv = false) => ({
  model, state: ends(String(text)), keep_alive: '15m',
  questions: {
    ...Object.fromEntries(questions.map((q) => [q.name, { type: 'choice', instructions: q.instructions, criteria: Object.fromEntries(q.choices.map((c) => [c.value, c.description || c.value])) }])),
    ...(priv ? { private: PRIVATE } : {})
  }
})

/** Ollama's answer in the shape of the cloud's decision models (`lectureDecision` reads it), and the kind of private data, or null. */
export const readAnswer = (body) => {
  const a = body !== null && typeof body === 'object' && body.answers !== null && typeof body.answers === 'object' ? body.answers : null
  if (a === null) return null
  const round = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null)
  const answers = Object.keys(a).filter((k) => a[k] !== null && typeof a[k] === 'object' && typeof a[k].choice === 'string')
    .map((k) => ({ type: 'choice', name: k, choice: a[k].choice, confidence: round(a[k].confidence), probabilities: Object.entries(a[k].probabilities || {}).map(([value, p]) => ({ value, probability: round(p) })) }))
  if (answers.length === 0) return null
  const p = a.private && a.private.probabilities
  let kind = null
  if (p !== null && typeof p === 'object' && Number.isFinite(p.none) && 1 - p.none >= PRIVATE_SURE) {
    const top = Object.keys(KINDS).sort((x, y) => (p[y] || 0) - (p[x] || 0))[0]
    kind = KINDS[top]
  }
  return { answers, usage: body.usage, private: kind }
}

/**
 * `reader()` the model of this computer used without being asked for, or null; `decides(name)` whether a model labels rather than writes;
 * `ask(model, text, { questions, priv, waitMs })` → `{ body }`, or `{ code }` (late, busy, paused, error).
 */
export function createLocalReader ({ base = ollamaBase, fetch: get = fetch, now = () => Date.now() } = {}) {
  let list = { at: -Infinity, models: [] }
  let reading = null
  const models = async () => {
    if (now() - list.at < LIST_MS) return list.models
    if (reading === null) {
      reading = (async () => {
        let found = []
        try {
          const r = await get(base() + '/api/tags', { signal: AbortSignal.timeout(1000) })
          const j = r.ok ? await r.json() : null
          if (j !== null && Array.isArray(j.models)) found = j.models.filter((m) => m !== null && typeof m === 'object' && typeof m.name === 'string' && !remote(m))
        } catch (e) { /* no Ollama: no reader here */ }
        list = { at: now(), models: found }
        return found
      })().finally(() => { reading = null })
    }
    return reading
  }
  const decides = async (name) => (await models()).some((m) => m.name === name && Array.isArray(m.capabilities) && m.capabilities.includes('decision'))
  const reader = async () => { for (const n of LOCAL_READERS) if (await decides(n)) return n; return null }

  let busy = false // a late reading is still running: the model is loading, or this computer is slow
  let late = 0
  let until = -Infinity
  let incompatible = null
  const ask = async (model, text, { questions, priv = false, waitMs = LOCAL_WAIT_MS } = {}) => {
    if (incompatible?.model === model && now() < incompatible.until) return { code: 'paused' }
    if (now() < until) return { code: 'paused' }
    if (busy) return { code: 'busy' }
    // Not cut at the wait: the call goes on, so that the model is loaded for the next message.
    const call = (async () => {
      try {
        const r = await get(base() + '/v1/systemone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(questionsFor(model, text, questions, priv)), signal: AbortSignal.timeout(LOAD_MS) })
        // Ollama can still advertise an obsolete download as decision-capable.
        if (r.status === 400 && (await r.json())?.error?.includes?.('was downloaded in a format that is no longer supported')) {
          incompatible = { model, until: now() + LIST_MS }
          return { code: 'error' }
        }
        const body = r.ok ? readAnswer(await r.json()) : null
        if (body === null) list.at = -Infinity // removed since, or an Ollama too old: looked at again
        return body === null ? { code: 'error' } : { body }
      } catch (e) { return { code: 'error' } }
    })()
    let timer
    const out = await Promise.race([call, new Promise((resolve) => { timer = setTimeout(() => resolve({ code: 'late' }), waitMs) })])
    clearTimeout(timer)
    if (out.code !== 'late') { late = 0; return out }
    busy = true
    call.finally(() => { busy = false })
    // Late twice running: this computer is too slow for it now. Left alone for ten minutes rather than making each message wait.
    late += 1
    if (late >= 2) { late = 0; until = now() + PAUSE_MS }
    return out
  }
  return { reader, decides, ask }
}
