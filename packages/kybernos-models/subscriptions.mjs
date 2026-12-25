// Local, opt-in providers. The official clients own sign-in.
// Persist only the selection, never credentials, quota snapshots or chat text.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildAgyPrompt, buildCheckpoint } from './agy-context.mjs'
import { agyTurn, claudeTurn } from './claude-tools.mjs'
import { claudeRoutes } from './claude-catalog.mjs'
import { buildTitle } from './claude-title.mjs'

// The last four are the Workers' own CLIs (cli-chat.mjs); like Antigravity they need typed attachments from the engine.
const names = {
  'claude-local': 'Claude Subscription', 'agy-local': 'Antigravity Subscription',
  'gemini-local': 'Gemini CLI', 'qwen-local': 'Qwen Code', 'opencode-local': 'OpenCode CLI', 'hermes-local': 'Hermes'
}
const textOnly = p => p === 'hermes-local'
// These clients are sent a bounded excerpt whatever the length of the chat, so the chat itself never has to be shortened for them.
// The engine still asks for a capacity: without one it refuses to switch an ongoing chat to the model.
const excerpt = { contextWindow: 1000000, context: { contextWindow: 1000000 } }
const empty = () => ({ enabled: false, models: [] })
const offline = () => ({ installed: false, connected: false, plan: '', models: [], quotas: [] })

export function mountSubscriptions (ctx, local, probe) {
  return ctx.inject(['llm'], scope => {
    try {
      scope.effect(() => local.mount(scope.get('llm')), 'kybernos-models: local subscriptions')
      scope.on('kybernos/max-reviewer', () => () => local.maxReviewer(probe))
    } catch { /* optional on older engines */ }
  })
}

export function subscriptions ({ dir, status, run, agySupported, getAttachments = () => undefined }) {
  let registration
  const supported = p => Boolean(registration && (p === 'claude-local' || (Object.hasOwn(names, p) && agySupported)))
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
    const inputModalities = textOnly(provider) ? ['text'] : ['text', 'image']
    if (!supported(provider) || !state.enabled) return []
    const rows = provider === 'claude-local' ? claudeRoutes(state.models) : state.models.map(m => ({ ...m, ...excerpt }))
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
      const text = textOnly(p) ? { en: 'Recent context', fr: 'Contexte récent' } : { en: 'Recent context + images', fr: 'Contexte récent + images' }
      return catalog(p).map(m => ({ ...m, badge: { text, tone: 'info' } }))
    },
    async resolveModel (p, id) { return resolve(p, id) },
    async prepareCall (p, id) { return { model: resolve(p, id), stream: options => adapter.stream(options) } },
    async * stream (options) {
      const { provider, model, signal } = options
      resolve(provider, model) // Recheck at dispatch, even if a call was prepared before disable.
      signal?.throwIfAborted()
      const compact = provider === 'claude-local' && options.purpose === 'compaction'
      if (options.purpose !== undefined && options.purpose !== 'compaction' && options.purpose !== 'session-title') {
        throw new Error('Unsupported subscription request purpose.')
      }
      const title = provider === 'claude-local' && options.purpose === 'session-title'
      let { prompt, toolProtocol, token, parse, direct, expand } = title ? buildTitle(options) : compact ? buildCheckpoint(options) : provider === 'claude-local'
        ? await claudeTurn(options, getAttachments()) : provider === 'agy-local' ? await agyTurn(options, getAttachments()) : { prompt: await buildAgyPrompt(options, getAttachments()) }
      const route = resolve(provider, model)
      const effort = options.reasoningEffort ?? route.reasoning?.defaultEffort
      if (provider === 'claude-local' && effort !== undefined && !route.reasoning?.efforts.some(x => x.id === effort)) throw new Error('Disabled Claude effort.')
      const selection = provider === 'claude-local' && effort !== undefined ? `${model.split('~')[0]}~${effort}` : model
      let text = ''
      let index = 0, emitted = 0
      const activityEvents = provider === 'claude-local' && !compact && !title
      // One bounded, read-only clarification; never emit it as a DSH tool call.
      for (let round = 0; !direct && round < 2; round++) {
        try {
          for await (const part of run({ provider, model: selection, prompt, signal, toolProtocol, activityEvents })) {
            signal?.throwIfAborted()
            if (!part) continue
            if (part.type === 'thinking') {
              if (!activityEvents || text || index) continue
              const status = 'Claude · Thinking…'
              yield { type: 'block-start', index, blockType: 'reasoning' }
              yield { type: 'reasoning-delta', index, text: status }
              yield { type: 'block-end', index, block: { type: 'reasoning', text: status } }
              index++
              continue
            }
            text += part
            // Hold potential JSON requests and split protocol tokens until classified.
            if (parse && /^\s*(?:$|[\[{`])/.test(text)) continue
            let end = text.length
            if (token) {
              if (text.includes(token)) throw new Error('Malformed tool request.')
              for (let n = Math.min(token.length - 1, end - emitted); n > 0; n--) {
                if (text.endsWith(token.slice(0, n))) { end -= n; break }
              }
            }
            if (end === emitted) continue
            if (!emitted) yield { type: 'block-start', index, blockType: 'text' }
            yield { type: 'text-delta', index, text: text.slice(emitted, end) }
            emitted = end
          }
        } catch (error) {
          if (error?.code !== 'RATE_LIMIT') throw error
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: error.message } } }
          return
        }
        if (!text) throw new Error('The local client returned no text.')
        if (round || emitted || !expand) break
        signal?.throwIfAborted()
        const detailed = await expand(text)
        if (!detailed) break
        resolve(provider, model)
        signal?.throwIfAborted()
        ;({ prompt, toolProtocol, token, parse } = detailed)
        text = ''
      }
      if (parse || direct) {
        signal?.throwIfAborted()
        resolve(provider, model)
        const request = direct ?? parse(text)
        if (request) {
          for (const block of Array.isArray(request) ? request : [request]) {
            signal?.throwIfAborted()
            yield { type: 'block-start', index, blockType: 'tool-call' }
            yield { type: 'tool-call-delta', index, id: block.id, name: block.name, argumentsDelta: block.arguments }
            yield { type: 'block-end', index, block }
            index++
          }
          yield { type: 'finish', reason: { kind: 'tool-calls' } }
          return
        }
        if (!emitted) yield { type: 'block-start', index, blockType: 'text' }
        if (emitted < text.length) yield { type: 'text-delta', index, text: text.slice(emitted) }
      }
      yield { type: 'block-end', index, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  const pending = new Map()
  async function handle (body) {
    const { provider: p, action, enabled, selected } = body ?? {}
    // What the cards say. Read from the saved selections: no client is started.
    if (action === 'list') return { ok: true, enabled: Object.keys(names).filter(id => catalog(id).length > 0) }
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
    enabled: p => supported(p) && read(p).enabled,
    async maxReviewer (probe) {
      const selected = () => catalog('claude-local').some(m => m.id === 'claude-opus-5-6')
      if (!selected()) return false
      const info = await probe()
      return info?.connected === true && info.plan === 'Max' && selected()
    },
    mount (llm) {
      registration = llm.registerAdapter(Object.keys(names), adapter)
      return () => { registration(); registration = undefined }
    }
  }
}
