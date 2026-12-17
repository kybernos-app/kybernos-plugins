// Local, opt-in providers. The official clients own sign-in.
// Persist only the selection, never credentials, quota snapshots or chat text.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildAgyPrompt, buildCheckpoint } from './agy-context.mjs'
import { claudeTurn } from './claude-tools.mjs'
import { claudeRoutes } from './claude-catalog.mjs'

const names = { 'claude-local': 'Claude Subscription', 'agy-local': 'Antigravity Subscription' }
const empty = () => ({ enabled: false, models: [] })
const offline = () => ({ installed: false, connected: false, plan: '', models: [], quotas: [] })

export function subscriptions ({ dir, status, run, agySupported, getAttachments = () => undefined }) {
  let registration
  const supported = p => Boolean(registration && (p === 'claude-local' || (p === 'agy-local' && agySupported)))
  const file = p => join(dir, `${p}.json`)
  const read = p => {
    if (!Object.hasOwn(names, p)) return empty()
    try {
      const state = JSON.parse(readFileSync(file(p), 'utf8'))
      if (typeof state.enabled === 'boolean' && Array.isArray(state.models) && state.models.every(m => typeof m.id === 'string' && typeof m.name === 'string')) return state
    } catch { /* missing or unreadable: never enable */ }
    return empty()
  }
  const catalog = provider => {
    const state = read(provider)
    const inputModalities = ['text', 'image']
    if (!supported(provider) || !state.enabled) return []
    const rows = provider === 'claude-local' ? claudeRoutes(state.models) : state.models
    return rows.map(m => ({ ...m, provider, inputModalities }))
  }
  const resolve = (p, id) => {
    const [base, legacy] = p === 'claude-local' ? id.split('~') : [id]
    const m = catalog(p).find(m => m.id === base)
    if (!m) throw new Error('This subscription model is not enabled.')
    if (legacy !== undefined) {
      if (id !== `${base}~${legacy}` || !m.reasoning?.efforts.some(x => x.id === legacy)) throw new Error('Disabled Claude effort.')
      return { ...m, id, reasoning: { ...m.reasoning, defaultEffort: legacy } }
    }
    return m
  }
  const adapter = {
    providerInfo: id => ({ id, name: names[id] }),
    providerRetryPolicy: () => ({ mode: 'normal', maxRetries: 0, retryableCodes: ['RATE_LIMIT'], initialDelayMs: 1000, maxDelayMs: 1000, jitterRatio: 0 }),
    imageRequestPricing: () => undefined,
    imageRequestTarget (p) {
      if (!supported(p)) throw new Error('Unsupported subscription.')
      return { width: 1280, height: 1280, maxImageBytes: 1048576, imageTargetBytes: 524288 }
    },
    async listModels (p) {
      const text = { en: 'Recent context + images', fr: 'Contexte récent + images' }
      return catalog(p).map(m => ({ ...m, badge: { text, tone: 'info' } }))
    },
    async resolveModel (p, id) { return resolve(p, id) },
    async prepareCall (p, id) { return { model: resolve(p, id), stream: options => adapter.stream(options) } },
    async * stream (options) {
      const { provider, model, signal } = options
      resolve(provider, model) // Recheck at dispatch, even if a call was prepared before disable.
      signal?.throwIfAborted()
      const compact = provider === 'claude-local' && options.purpose === 'compaction'
      const { prompt, toolProtocol, parse, direct } = compact ? buildCheckpoint(options) : provider === 'claude-local'
        ? await claudeTurn(options, getAttachments()) : { prompt: await buildAgyPrompt(options, getAttachments()) }
      const route = resolve(provider, model)
      const effort = options.reasoningEffort ?? route.reasoning?.defaultEffort
      if (provider === 'claude-local' && effort !== undefined && !route.reasoning?.efforts.some(x => x.id === effort)) throw new Error('Disabled Claude effort.')
      const selection = provider === 'claude-local' && effort !== undefined ? `${model.split('~')[0]}~${effort}` : model
      let text = ''
      if (!direct) {
        try {
          for await (const part of run({ provider, model: selection, prompt, signal, toolProtocol })) {
            signal?.throwIfAborted()
            if (!part) continue
            if (parse) { text += part; continue }
            if (!text) yield { type: 'block-start', index: 0, blockType: 'text' }
            text += part
            yield { type: 'text-delta', index: 0, text: part }
          }
        } catch (error) {
          if (error?.code !== 'RATE_LIMIT') throw error
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: error.message } } }
          return
        }
        if (!text) throw new Error('The local client returned no text.')
      }
      if (parse || direct) {
        signal?.throwIfAborted()
        resolve(provider, model)
        const block = direct ?? parse(text)
        if (block) {
          yield { type: 'block-start', index: 0, blockType: 'tool-call' }
          yield { type: 'tool-call-delta', index: 0, id: block.id, name: block.name, argumentsDelta: block.arguments }
          yield { type: 'block-end', index: 0, block }
          yield { type: 'finish', reason: { kind: 'tool-calls' } }
          return
        }
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
      }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  const pending = new Map()
  async function handle (body) {
    const { provider: p, action, enabled, selected } = body ?? {}
    if (typeof p !== 'string' || !Object.hasOwn(names, p) || !['save', 'status', 'delete'].includes(action)) return { ok: false, error: 'invalid-request' }
    if (!pending.has(p)) pending.set(p, Promise.resolve().then(() => status(p)).catch(offline).finally(() => pending.delete(p)))
    const info = await pending.get(p)
    let state = read(p)
    if (action !== 'status') {
      if (action === 'delete') state = empty()
      else {
        if (typeof enabled !== 'boolean' || !Array.isArray(selected) || selected.length > 100 || new Set(selected).size !== selected.length) return { ok: false, error: 'invalid-selection' }
        if (enabled && (!supported(p) || !info.connected || !selected.length || (p === 'claude-local' && (!info.plan || info.plan === 'Free')))) return { ok: false, error: 'unavailable' }
        const available = enabled ? info.models : [...info.models, ...state.models]
        const models = selected.map(id => available.find(m => m.id === id))
        if (models.includes(undefined)) return { ok: false, error: 'unknown-model' }
        state = { enabled, models: models.map(({ id, name }) => ({ id, name })) }
      }
      mkdirSync(dir, { recursive: true })
      const tmp = file(p) + '.tmp-' + process.pid
      writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
      renameSync(tmp, file(p))
      registration?.replace(Object.keys(names))
    }
    return { ok: true, ...info, enabled: state.enabled, selected: state.models.map(m => m.id), supported: supported(p) }
  }
  return {
    handle,
    mount (llm) {
      registration = llm.registerAdapter(Object.keys(names), adapter)
      return () => { registration(); registration = undefined }
    }
  }
}
