// The browser half: contract (plugin object, slot ids, strings in both languages, tokens not colours) and the pure
// helpers behind the numbers. Runs without DSH and without a browser: client.js is evaluated against a stub loader.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { fakeHelp } from '../kybernos-hub/fake-help.mjs'

let fail = 0
const ok = (name, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')

// ── a stub loader + a React that only builds plain objects ──────────────────────────────────────────────────────
let captured = null
const posts = []
globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, __KB_LANG_RESOLVE__: () => 'fr', addEventListener () {}, removeEventListener () {} }
globalThis.document = { documentElement: { lang: 'fr' }, querySelector: () => null, head: { appendChild () {} }, createElement: () => ({ setAttribute () {} }) }
globalThis.fetch = (url, init) => { posts.push({ url, init }); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }) }
const React = { createElement: (type, props, ...kids) => ({ type, props, kids }), useState: (v) => [v, () => {}], useEffect () {}, useRef: (v) => ({ current: v }), useMemo: (f) => f(), useCallback: (f) => f }
await import('data:text/javascript,' + encodeURIComponent('/* load */'))
// eslint-disable-next-line no-new-func
new Function(src)()
ok('registers one module with the loader', captured !== null && captured.id === '@local/kybernos-usage')
const plugin = captured.factory((name) => (name === 'react' ? React : undefined))
ok('factory returns a plugin object with apply and inject', plugin !== undefined && typeof plugin.apply === 'function' && Array.isArray(plugin.inject) && plugin.inject.includes('slots'))
const T = plugin.__test

// ── slots ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const regs = []
  const ctx = { effect: (fn) => fn(), slots: { inject: (name, fn) => fn(), register: (meta, comp) => { regs.push({ meta, comp }) } } }
  plugin.apply(ctx)
  const dock = regs.find((r) => r.meta.name === 'conversation.composer.dock')
  const sec = regs.find((r) => r.meta.name === 'settings.section')
  ok('a chip in the composer dock', dock !== undefined && dock.meta.id === 'kybernos-usage-chip')
  ok('the dock id does not collide with the core usage probe', dock.meta.id !== 'kybernos-usage')
  ok('under the composer only an invisible probe is left: it draws nothing (the ring moved to the chat metrics, 2026-12-11)', dock.comp({ sessionId: 's1', useProjection: () => undefined }).type === T.Reporter && T.Reporter({ sessionId: 's1', useProjection: () => undefined }) === null)
  ok('the context is handed to the core\'s Chat metrics through window.__KB_USAGE_METRICS__', globalThis.window.__KB_USAGE_METRICS__ === T.Metrics)
  ok('DSH\'s own context gauge under the composer is hidden (the chat metrics say it)', T.CSS.includes('[data-composer-dock]>span:has(>button[aria-haspopup="dialog"]){display:none!important}'))
  {
    const proj = (k) => (k === 'contextPressure' ? { pressureTokens: 18000, contextWindow: 200000 } : (k === 'modelSelection' ? { lastUsed: { provider: 'kybernos', model: 'glm' } } : undefined))
    const m = T.Metrics({ sessionId: 's1', useProjection: proj })
    ok('the metrics block retains context without duplicating plan usage', m.type === 'dl' && m.props['data-kb'] === 'usage-metrics' && m.kids[0].type === T.ContextRow && m.kids.length === 1)
    const slot = regs.find((r) => r.meta.name === 'conversation.session.panel.section' && r.meta.id === 'kybernos-plan-usage')
    ok('plan is its own native section', slot?.meta.order === 14 && slot.comp({}).type === T.PlanSection && slot.meta.label() === T.L('rowPlan'))
    const saved = T.planStore.value
    const useState = React.useState
    const windows = [18000, 86400, 604800, 2592000].map((window_seconds, i) => T.windowView({ window_seconds, used_percent: i + 21 }))
    T.planStore.value = { connected: true, personal: true, windows }
    const compact = JSON.stringify(T.PlanSection({ useProjection: proj }))
    ok('compact plan shows only 5h and 7d in the panel without a popup', compact.includes('21%') && compact.includes('23%') && !compact.includes('22%') && !compact.includes('24%') && !compact.includes('dialog'))
    const state = []
    const renderQuota = () => {
      let n = 0
      React.useState = initial => {
        const i = n++
        if (!(i in state)) state[i] = initial
        return [state[i], next => { state[i] = next }]
      }
      return T.PlanSection({ useProjection: proj }).kids[1][0]
    }
    renderQuota().props.onPointerEnter({ pointerType: 'touch' })
    ok('touch does not trigger a transient preview', !renderQuota().props.open)
    renderQuota().props.onPointerEnter({ pointerType: 'mouse' })
    ok('hover previews the quota detail', renderQuota().props.open)
    renderQuota().kids[0].props.onClick({ preventDefault () {} })
    renderQuota().props.onPointerLeave()
    ok('click pins the detail after pointer leave', renderQuota().props.open)
    renderQuota().props.onKeyDown({ key: 'Escape' })
    ok('Escape clears the pinned detail', !renderQuota().props.open)
    React.useState = (v) => [v === false ? true : v, () => {}]
    const detail = JSON.stringify(T.ContextRow({ sessionId: 's1', useProjection: proj }))
    ok('expanded context reports available tokens and occupancy', detail.includes('182') && detail.includes(T.L('ctxAvailable')) && detail.includes('9%'))
    const over = JSON.stringify(T.ContextRow({ useProjection: () => ({ pressureTokens: 210000, contextWindow: 200000 }) }))
    ok('over-capacity context cannot show a negative available balance', over.includes('0 tokens') && over.includes('100%') && !over.includes('-10'))
    const full = JSON.stringify(T.PlanSection({ useProjection: proj }))
    ok('expanded limits include every window and the existing plan actions', ['21%', '22%', '23%', '24%', 'buy-credits', 'upgrade-plan', 'see-all'].every((k) => full.includes(k)))
    T.planStore.value.personal = false
    ok('a member cannot buy or upgrade from the session panel', !/buy-credits|upgrade-plan/.test(JSON.stringify(T.PlanSection({ useProjection: proj }))))
    T.planStore.value = saved; React.useState = useState
    const now = Date.now(); const w = { ...windows[0], releaseAt: now + 90 * 60000 }
    ok('only show future, server-reported releases in local time', T.panelWhen(w, now).short.includes('1h 30m') && T.panelWhen(w, now).full === T.whenSentence(w) && T.panelWhen(w, w.releaseAt) === null && T.panelWhen(windows[0], now) === null)
    const row = T.ContextRow({ sessionId: 's1', useProjection: proj })
    ok('the context row says the share and the tokens, like DSH\'s gauge', JSON.stringify(row).includes('9') && JSON.stringify(row).includes('~18') && JSON.stringify(row).includes('200'))
    ok('no context reading, no row', T.ContextRow({ useProjection: () => undefined }) === null)
    ok('the plan row is drawn only on a Kybernos model', T.PlanSection({ useProjection: (k) => (k === 'modelSelection' ? { lastUsed: { provider: 'deepseek', model: 'pro' } } : undefined) }) === null)
  }
  ok('a Settings page', sec !== undefined && sec.meta.id === 'kybernos-usage' && sec.meta.label === 'Usage')
  const strip = regs.find((r) => r.meta.id === 'kybernos-usage-limit')
  ok('a limit strip in the composer dock, after the chip and the other bundles\' pills', strip !== undefined && strip.meta.name === 'conversation.composer.dock' && strip.meta.order > dock.meta.order && strip.meta.order >= 99)
  ok('the strip component never throws on odd props', (() => { try { strip.comp(null); strip.comp({}); return true } catch (e) { return false } })())
  ok('the dock component never throws on odd props', (() => { try { dock.comp(null); dock.comp({}); return true } catch (e) { return false } })())
  ok('ContextInsightBlock renders breakdown, top tools, compactions and shell savings', (() => {
    const empty = T.ContextInsightBlock({ insight: null })
    const tree = T.ContextInsightBlock({
      insight: {
        active: { totalTokens: 10000, toolTokens: 7000, conversationTokens: 2000, injectedTokens: 600, systemTokens: 400, topTools: [{ name: 'bash', tokens: 5000, calls: 4 }] },
        compactions: { count: 2, failures: 0 },
        compression: { compressedCount: 1 }
      }
    })
    const dump = JSON.stringify(tree)
    return empty === null && tree !== null && tree.props['data-kb'] === 'kybernos-context-insight' && dump.includes('bash') && dump.includes('2 compactages') && dump.includes('1 sortie shell')
  })())
}

// ── strings: both languages, same placeholders ─────────────────────────────────────────────────────────────────
{
  const keys = Object.keys(T.S)
  ok('there are strings', keys.length > 40)
  const holes = (t) => (t.match(/\{\w+\}/g) || []).sort().join()
  const bad = keys.filter((k) => !Array.isArray(T.S[k]) || T.S[k].length !== 2 || T.S[k][0].trim() === '' || T.S[k][1].trim() === '' || holes(T.S[k][0]) !== holes(T.S[k][1]))
  ok('every string has a French and an English side with the same placeholders', bad.length === 0, bad.join(','))
  const used = new Set([...src.matchAll(/L\(\s*'([A-Za-z0-9]+)'/g)].map((m) => m[1]))
  ok('no string is used without being defined', [...used].every((k) => keys.includes(k)), [...used].filter((k) => !keys.includes(k)).join(','))
  ok('no string is defined without being used', keys.every((k) => used.has(k)), keys.filter((k) => !used.has(k)).join(','))
}

// ── styles: tokens, not colours ─────────────────────────────────────────────────────────────────────────────────
{
  const noVars = T.CSS.replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, '')
  const hex = (noVars.match(/#[0-9a-fA-F]{3,8}\b/g) || []).filter((c) => c.toLowerCase() !== '#fff')
  ok('colours come from DSH tokens (only fallbacks inside var() and the switch knob)', hex.length === 0, hex.join(','))
  ok('the prefix is private', /\.kbus-/.test(T.CSS) && !/\.(kb|kbm|kbs)-/.test(T.CSS))
  ok('motion respects reduced-motion', /prefers-reduced-motion/.test(T.CSS))
}
ok('stable test hooks exist', ['kybernos-plan-usage', 'kybernos-usage-pill', 'kybernos-usage-card', 'kybernos-usage-page', 'kybernos-usage-plan', 'kybernos-usage-budget', 'limit-strip', 'limit-plans', 'limit-hide', 'limit-upgrade', 'limit-own', 'limit-ask'].every((k) => src.includes("'" + k + "'")))

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const NB = ' '
  ok('money, French', T.fmtMoney(0.4783) === '0,48' + NB + '$')
  ok('money below a cent', T.fmtMoney(0.004) === '<0,01' + NB + '$')
  ok('money rejects junk', T.fmtMoney(NaN) === '—' && T.fmtMoney('x') === '—')
  // F23: the unit follows the locale — « 5,64 $ » in French, « $5.64 » in English.
  {
    const prev = globalThis.window.__KB_LANG_RESOLVE__
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
    ok('money, English: unit before the amount', T.fmtMoney(5.64) === '$5.64', T.fmtMoney(5.64))
    globalThis.window.__KB_LANG_RESOLVE__ = prev
  }
  ok('tokens', T.fmtTok(240000) === '240' + NB + 'k' && T.fmtTok(3400000) === '3,4' + NB + 'M' && T.fmtTok(512) === '512')
  ok('percent', T.fmtPct(0.376) === '38' + NB + '%')
  ok('price from a models.dev match', JSON.stringify(T.priceOf({ costIn: '0.6', costOut: '2.4', cacheRead: '0.06', cacheWrite: '' })) === JSON.stringify({ in: 0.6, out: 2.4, cr: 0.06, cw: null }))
  ok('no price when the match is empty', T.priceOf(null) === null && T.priceOf({ costIn: '', costOut: '' }) === null)
  const p = { in: 0.6, out: 2.4, cr: 0.06, cw: null }
  ok('cost: four counters, cache write falls back to the input rate', Math.abs(T.costOf({ u: 1e6, o: 1e6, cr: 1e6, cw: 1e6 }, p) - (0.6 + 2.4 + 0.06 + 0.6)) < 1e-9)
  ok('saved by the cache', Math.abs(T.saved({ u: 0, o: 0, cr: 1e6, cw: 0 }, p) - 0.54) < 1e-9)
  ok('kinds', T.kindOf('kybernos/deepseek-pro', null) === 'plan' && T.kindOf('ollama/qwen', null) === 'free' && T.kindOf('opencode-free/glm', null) === 'free'
    && T.kindOf('deepseek/pro', p) === 'priced' && T.kindOf('acme/x', null) === 'unknown' && T.kindOf('acme/free', { in: 0, out: 0, cr: null, cw: null }) === 'free')
  ok('provider split', JSON.stringify(T.splitKey('deepseek/deepseek-v4/pro')) === JSON.stringify({ provider: 'deepseek', model: 'deepseek-v4/pro' }) && T.splitKey('solo').provider === '')
}
{ // aggregate: plan never priced, unknown counted apart, cache share leaves the plan out
  const price = { in: 0.6, out: 2.4, cr: 0.06, cw: null }
  const summary = {
    models: { 'deepseek/pro': { u: 1e6, o: 1e6, cr: 9e6, cw: 0 }, 'kybernos/pro': { u: 5e6, o: 1e6, cr: 5e6, cw: 0 }, 'acme/mystery': { u: 2e5, o: 1e5, cr: 0, cw: 0 }, 'ollama/qwen': { u: 3e5, o: 1e5, cr: 0, cw: 0 } },
    daily: [{ day: '2026-10-11', models: { 'deepseek/pro': { u: 1e6, o: 0, cr: 0, cw: 0 } } }, { day: '2026-10-12', models: { 'deepseek/pro': { u: 0, o: 1e6, cr: 9e6, cw: 0 }, 'kybernos/pro': { u: 5e6, o: 0, cr: 0, cw: 0 } } }],
  }
  const a = T.aggregate(summary, { 'deepseek/pro': price, 'kybernos/pro': null, 'acme/mystery': null, 'ollama/qwen': null })
  ok('aggregate: only priced models are in the cost', Math.abs(a.cost - (0.6 + 2.4 + 9 * 0.06)) < 1e-9, String(a.cost))
  ok('aggregate: unknown tokens counted apart', a.unknownTokens === 3e5)
  ok('aggregate: own tokens exclude the plan', a.ownTokens === (1e6 + 1e6 + 9e6) + 3e5 + (3e5 + 1e5), String(a.ownTokens))
  ok('aggregate: cache share ignores the plan', Math.abs(a.cacheShare - 9e6 / (1e6 + 9e6 + 2e5 + 3e5 + 0)) < 0.03, String(a.cacheShare))
  ok('aggregate: daily cost and peak', a.daily.length === 2 && Math.abs(a.daily[0].cost - 0.6) < 1e-9 && Math.abs(a.peak - (2.4 + 0.54)) < 1e-9)
  ok('aggregate: rows say what each one is', a.rows.find((r) => r.key === 'kybernos/pro').kind === 'plan' && a.rows.find((r) => r.key === 'acme/mystery').kind === 'unknown' && a.rows.find((r) => r.key === 'ollama/qwen').kind === 'free')
  ok('aggregate survives junk', T.aggregate(null, {}).cost === 0 && T.aggregate({}, {}).rows.length === 0)
  // pilot U.8, I.4: the plan's models by model and by day, in tokens (the page showed only percentages)
  const pu = T.planUse(summary)
  ok('plan use: only the plan, by model', pu.tokens === 11e6 && pu.rows.length === 1 && pu.rows[0].model === 'pro' && pu.rows[0].tokens === 11e6, JSON.stringify(pu.rows))
  ok('plan use: by day, with its peak', pu.daily.length === 2 && pu.daily[0].tokens === 0 && pu.daily[1].tokens === 5e6 && pu.peak === 5e6, JSON.stringify(pu.daily))
  ok('plan use survives junk', T.planUse(null).tokens === 0 && T.planUse({}).rows.length === 0)
  const sc = T.sessionCost({ 'deepseek/pro': { u: 1e6, o: 0, cr: 0, cw: 0 }, 'acme/mystery': { u: 1000, o: 0, cr: 0, cw: 0 } }, { 'deepseek/pro': price })
  ok('session cost counts unknown apart', Math.abs(sc.cost - 0.6) < 1e-9 && sc.unknown === 1000)
}
{ // plan windows as the server gives them: percent always, a reset time only once used up
  const w = T.windowView({ kind: 'member', window_seconds: 18000, used_percent: 38, exhausted: false, resets_at: null }, null)
  ok('window: 5 h, 38 %, no reset time', w.label.includes('5') && w.pct === 38 && w.backAt === null && w.releaseAt === null)
  const x = T.windowView({ kind: 'member', window_seconds: 18000, used_percent: 100, exhausted: true, resets_at: '2026-10-12T11:40:00.000Z' }, '2026-10-12T10:00:00.000Z')
  ok('window: used up tells when it frees up, on the server clock', Math.abs(x.backAt - (Date.now() + 100 * 60000)) < 2000, String(x.backAt))
  const lifted = T.windowView({ kind: 'member', window_seconds: 604800, used_percent: 100, exhausted: false, lifted: true, resets_at: '2026-10-12T12:00:00.000Z' }, '2026-10-12T10:00:00.000Z')
  ok('window: at 100 % paid past by a top-up, it still tells when it goes back under 100 %', lifted.lifted === true && Math.abs(lifted.backAt - (Date.now() + 120 * 60000)) < 2000)
  const rel = T.windowView({ kind: 'member', window_seconds: 86400, used_percent: 40, exhausted: false, next_release_at: '2026-10-12T10:30:00.000Z' }, '2026-10-12T10:00:00.000Z')
  ok('window: the server\'s next_release_at (when it gives one) is kept, on this clock', rel.backAt === null && Math.abs(rel.releaseAt - (Date.now() + 30 * 60000)) < 2000)
  ok('window: a time already past is no time', T.windowView({ kind: 'member', window_seconds: 86400, used_percent: 40, next_release_at: '2026-10-12T09:00:00.000Z' }, '2026-10-12T10:00:00.000Z').releaseAt === null)
  ok('window: 30 days', T.windowView({ kind: 'member', window_seconds: 2592000, used_percent: 21, exhausted: false }, null).label === '30 jours')

  // windowDays1 branch: singular for exactly one day, plural otherwise. The
  // L() calls in windowView use string literals (the used-string regex
  // /L\(\s*'([A-Za-z0-9]+)'/g requires them) so both sides stay reachable.
  const w1 = T.windowView({ kind: 'member', window_seconds: 86400, used_percent: 50, exhausted: false }, null)
  ok('window: 86400 s -> singular French day label', w1.label === '1 jour', String(w1.label))
  const w2 = T.windowView({ kind: 'member', window_seconds: 172800, used_percent: 50, exhausted: false }, null)
  ok('window: 172800 s -> plural French days label', w2.label === '2 jours', String(w2.label))
  ok('windowDays1 English singular', T.L('windowDays1', { n: 1 }) === '1 day' || T.L('windowDays1', { n: 1 }) === '1 jour', T.L('windowDays1', { n: 1 }))
  ok('windowDays English plural', T.L('windowDays', { n: 2 }) === '2 days' || T.L('windowDays', { n: 2 }) === '2 jours', T.L('windowDays', { n: 2 }))
  ok('windowDays1 pair: fr singular, en singular', T.S.windowDays1[0] === '{n} jour' && T.S.windowDays1[1] === '{n} day', JSON.stringify(T.S.windowDays1))
  ok('windowDays pair: fr plural, en plural', T.S.windowDays[0] === '{n} jours' && T.S.windowDays[1] === '{n} days', JSON.stringify(T.S.windowDays))
  ok('window: team pool is named', T.windowView({ kind: 'pool', window_seconds: 2592000, used_percent: 47 }, null).label.startsWith('Équipe'))
  ok('window: junk is dropped', T.windowView(null, null) === null && T.windowView({ window_seconds: 'x' }, null) === null)
  ok('window: percent is clamped', T.windowView({ kind: 'member', window_seconds: 3600, used_percent: 180 }, null).pct === 100)
  ok('tone: amber from 75 %, red at 100 %', T.tone(10) === 'ok' && T.tone(74) === 'ok' && T.tone(75) === 'warn' && T.tone(80) === 'warn' && T.tone(100) === 'err' && T.LIMIT_NEAR === 75)
}
{ // reporting: identical counters are posted once; a change inside the throttle is deferred
  posts.length = 0
  const u = { uncachedInputTokens: 10, outputTokens: 2, cacheReadTokens: 100, cacheWriteTokens: 0 }
  const m = { provider: 'deepseek', model: 'pro' }
  T.reportOne('sess-a', u, m, 'Title')
  T.reportOne('sess-a', u, m, 'Title')
  await new Promise((r) => setTimeout(r, 5))
  ok('same counters: one post', posts.length === 1 && posts[0].url === '/kybernos-usage/observe', String(posts.length))
  const body = JSON.parse(posts[0].init.body)
  ok('the post carries the session, the route and the counters', body.sessionId === 'sess-a' && body.provider === 'deepseek' && body.model === 'pro' && body.usage.cacheReadTokens === 100)
  T.reportOne('sess-a', { ...u, outputTokens: 50 }, m, 'Title')
  await new Promise((r) => setTimeout(r, 5))
  ok('a change inside the throttle window is deferred, not lost', posts.length === 1)
}

{ // C16-PLUG-3: hydrating history must not POST once per session.
  const projection = (n) => ({ tokenUsage: { outputTokens: n }, modelSelection: { lastUsed: { provider: 'p', model: 'm' } } })
  const byId = Object.fromEntries(Array.from({ length: 650 }, (_, i) => ['history-' + i, { projectionValues: projection(10) }]))
  const render = (sessionId) => T.Reporter({ sessionId, useSessions: (select) => select({ byId }), useProjection: (k) => byId[sessionId].projectionValues[k] })
  const effect = React.useEffect; const timeout = globalThis.setTimeout
  const pending = []
  posts.length = 0
  try {
    React.useEffect = (f) => f()
    globalThis.setTimeout = (f) => pending.push(f)
    render('history-0')
    render('history-0')
    ok('650 hydrated sessions: only the open chat reports, even on remount', posts.length === 1 && JSON.parse(posts[0].init.body).sessionId === 'history-0', String(posts.length))
    byId['history-17'].projectionValues = projection(12)
    render('history-0')
    for (const run of pending) run()
    const background = posts.map((p) => JSON.parse(p.init.body)).filter((p) => p.sessionId === 'history-17')
    ok('a background update reports its baseline before the delta', background.map((p) => p.usage.outputTokens).join() === '10,12')
    render('history-42')
    ok('switching chats reports only the newly opened chat', posts.length === 4 && JSON.parse(posts[3].init.body).sessionId === 'history-42')
  } finally { React.useEffect = effect; globalThis.setTimeout = timeout }
}

// ── L5-01: the lines under the title add up to the title ───────────────────────────────────────────────────────────────────
// The title and the cost count the tokens written to the cache (`tsum`, `costOf`); the card listed three lines and a three-segment bar,
// so as soon as `cw > 0` the lines no longer made the total and a person checking the counter could not redo it.
{
  const prevLang = globalThis.window.__KB_LANG_RESOLVE__
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
  const find = (node, test, out = []) => {
    if (node === null || typeof node !== 'object') return out
    if (test(node)) out.push(node)
    const kids = node.kids || []
    for (const c of Array.isArray(kids) ? kids.flat() : [kids]) find(c, test, out)
    return out
  }
  const text = (n) => (n === null || n === undefined || n === false ? '' : typeof n !== 'object' ? String(n) : (n.kids || []).flat().map(text).join(' '))
  ok('the own-key session card is gone with the chip under the composer (it was never drawn: dead code, 2026-12-11)', T.OwnBlock === undefined)
  globalThis.window.__KB_LANG_RESOLVE__ = prevLang
}

// ── L5-06: the store signature moves when ANY counter moves ────────────────────────────────────────────────────────────────────
// It decides the re-render and the report; reportOne compares four counters, the signature compared three, so an update where only the
// cache write advanced was neither drawn nor sent (the delta waited for the next update that moved something else).
{
  const store = (cw) => ({ byId: { 'session-abcd': { projectionValues: { tokenUsage: { uncachedInputTokens: 10, outputTokens: 2, cacheReadTokens: 100, cacheWriteTokens: cw } } } } })
  ok('the same counters give the same signature', T.storeSignature(store(5)) === T.storeSignature(store(5)))
  ok('only the cache write advancing changes the signature', T.storeSignature(store(5)) !== T.storeSignature(store(9)), T.storeSignature(store(5)))
  ok('a store with no counters, or junk, gives an empty signature without throwing', T.storeSignature({ byId: {} }) === '' && T.storeSignature(null) === '' && T.storeSignature({ byId: { x: null } }) === '')
}

// ── the page says what it is for (V-31) and carries the shared « ? How it works » button (A5-19) ─────────────────────────────
{
  const regs = []
  plugin.apply({ effect: (fn) => fn(), slots: { inject: (name, fn) => fn(), register: (meta, comp) => { regs.push({ meta, comp }) } } })
  const page = regs.find((r) => r.meta.name === 'settings.section')
  const Help = function Help () { return null }
  const fake = fakeHelp(React, Help)
  const draw = (lang, hub) => {
    globalThis.window.__KB_LANG_RESOLVE__ = () => lang
    if (hub === undefined) delete globalThis.window.__KB_HELP__; else globalThis.window.__KB_HELP__ = hub
    const el = page.comp()
    return typeof el.type === 'function' ? el.type(el.props) : el
  }
  const find = (node, test, out = []) => {
    if (node === null || typeof node !== 'object') return out
    if (test(node)) out.push(node)
    const kids = node.kids || []
    for (const c of Array.isArray(kids) ? kids.flat() : [kids]) find(c, test, out)
    return out
  }
  const text = (n) => (n === null || n === undefined ? '' : typeof n !== 'object' ? String(n) : (n.kids || []).flat().map(text).join(' '))
  const en = draw('en', { version: 1, ...fake })
  // With the Suite the two description paragraphs are the `lead` of its « ? » card ([what the page counts, what it covers]); they are no longer drawn under the title.
  const helpEn = find(en, (n) => n.type === fake.Title)[0]
  const forEn = Array.isArray(helpEn.props.lead) ? String(helpEn.props.lead[1]) : ''
  ok('a line says what the page covers: every model used here, in two kinds', /every model/i.test(forEn) && /Kybernos plan/i.test(forEn) && /key of your own/i.test(forEn) && /local model/i.test(forEn), forEn)
  // The lead says HOW each kind is counted, the next line only WHAT the page covers: the how was said twice, in two paragraphs one under the other.
  ok('how each kind is counted is said once (the lead), not again in the line that says what the page covers', /server counts/.test(T.S.pageLead[1]) && /worked out/.test(T.S.pageLead[1]) && !/counted (by|on)/i.test(T.S.pageFor[1]) && /le serveur compte/i.test(T.S.pageLead[0]) && !/compté (par|sur)/i.test(T.S.pageFor[0]), JSON.stringify([T.S.pageLead[1], T.S.pageFor[1]]))
  ok('…and how it differs from the console: the per-member and per-day detail of the plan stays there', /console/i.test(forEn) && /per member|by member/i.test(forEn) && /per day|by day/i.test(forEn), forEn)
  const fr = draw('kybernos', { version: 1, ...fake })
  const helpFr = find(fr, (n) => n.type === fake.Title)[0]
  const forFr = Array.isArray(helpFr.props.lead) ? String(helpFr.props.lead[1]) : ''
  ok('the French twin says the same, with « console »', /tous les modèles/i.test(forFr) && /console Kybernos/i.test(forFr), forFr)
  ok('the page draws its head through the Suite’s Title, once, for this bundle', find(en, (n) => n.type === fake.Title).length === 1 && find(en, (n) => n.type === fake.Title)[0].props.id === 'kybernos-usage')
  ok('with the Suite the page passes both description paragraphs to Help as `lead` (the plan sentence first), and its name as `title`, in English and in French', Array.isArray(helpEn.props.lead) && helpEn.props.lead.length === 2 && helpEn.props.lead[0] === T.S.pageLead[1] && helpEn.props.lead[1] === T.S.pageFor[1] && helpEn.props.title === T.S.title[1] && helpFr.props.lead[0] === T.S.pageLead[0] && helpFr.props.lead[1] === T.S.pageFor[0] && helpFr.props.title === T.S.title[0], JSON.stringify(helpEn.props))
  ok('the balance is drawn in dollars, formatted the French way for the built-in French as for the others (J18-11), and the unit « credits » is not shown any more', /new Intl\.NumberFormat\(lang\(\)\.slice\(0, 2\) === 'fr' \|\| lang\(\) === 'kybernos' \? 'fr-FR' : 'en-US', \{ style: 'currency', currency: 'USD'/.test(src) && /credit_balance_usd/.test(src) && !/creditsUnit/.test(src) && !/credit_balance_credits/.test(src))
  ok('the page title has no style of its own: it comes through the shared head, with no rule on the page heading or its row', /const pageHead = \(props\) => \{ try \{ if \(window\.__KB_HELP__ && window\.__KB_HELP__\.Title\) return h\(window\.__KB_HELP__\.Title, props\)/.test(src) && /pageHead\(\{ id: 'kybernos-usage'/.test(src) && !/\.kbus-page h2\{/.test(src) && !/kbus-titlerow/.test(src))
  ok('...and it no longer draws those paragraphs under the title', find(en, (n) => n.props && /\bkbus-lead\b/.test(n.props.className)).length === 0 && find(fr, (n) => n.props && /\bkbus-lead\b/.test(n.props.className)).length === 0)
  ok('without the Suite the two paragraphs are still drawn under the title, in this order', (() => { const t = find(draw('en'), (n) => n.props && /\bkbus-lead\b/.test(n.props.className)); return t.length === 2 && text(t[0]) === T.S.pageLead[1] && text(t[1]) === T.S.pageFor[1] && /\bkbus-for\b/.test(t[1].props.className) })())
  ok('without the Suite there is no button and the page still draws', (() => { const t = draw('en'); return t !== null && find(t, (n) => n.type === fake.Title).length === 0 && find(t, (n) => n.props && /\bkbus-for\b/.test(n.props.className)).length === 1 })())
}
// ── the page as the mock-up of 2026-12-25 draws it: three tabs, the windows that matter first, the details in a dialog, who may buy ──
{
  const walk = (node, out = []) => {
    if (Array.isArray(node)) { for (const c of node) walk(c, out); return out }
    if (node === null || typeof node !== 'object') return out
    out.push(node)
    walk(node.kids || [], out)
    return out
  }
  const text = (n) => (Array.isArray(n) ? n.map(text).join(' ') : (n === null || n === undefined ? '' : typeof n !== 'object' ? String(n) : text(n.kids || [])))
  const kb = (tree, name) => walk(tree).find((n) => n.props && n.props['data-kb'] === name)
  const act = (tree, name) => walk(tree).find((n) => n.props && n.props['data-act'] === name)
  const infos = (tree) => walk(tree).filter((n) => typeof n.type === 'function' && n.props && typeof n.props.text === 'string').map((n) => n.props.text).join(' ')
  const prevLang = globalThis.window.__KB_LANG_RESOLVE__
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
  delete globalThis.window.__KB_HELP__
  const kept = { value: T.planStore.value, at: T.planStore.at }
  const back = new Date(); back.setHours(14, 39, 0, 0)
  const win = (seconds, pct, extra = {}) => ({ seconds, pct, short: seconds / 3600 + ' h', exhausted: false, backAt: null, kind: 'member', ...extra })
  const plan = { connected: true, name: 'Plus', usd: null, blocked: false, noPlan: false, personal: true, role: 'owner', beside: { gift: { over: false, used: 60 }, added: 12.4 }, windows: [win(18000, 100, { exhausted: true, backAt: back.getTime() }), win(86400, 30), win(604800, 40), win(2592000, 12)] }

  // the head and its tabs
  const regs = []
  plugin.apply({ effect: (fn) => fn(), slots: { inject: (name, fn) => fn(), register: (meta, comp) => { regs.push({ meta, comp }) } } })
  const page = regs.find((r) => r.meta.name === 'settings.section')
  const draw = (p) => { T.planStore.value = p; T.planStore.at = Date.now(); const el = page.comp(); return typeof el.type === 'function' ? el.type(el.props) : el }
  const head = draw(plan)
  ok('three tabs, the plan first', walk(head).filter((n) => n.props && n.props.role === 'tab').map((n) => text(n) + ':' + n.props['aria-selected']).join('|') === 'Kybernos models:true|Your own keys:false|Chats:false', text(head))
  ok('the plan’s name and « Upgrade plan » stand beside the title', walk(head).some((n) => n.props && n.props.className === 'kbus-badge' && text(n) === 'Plus') && text(act(head, 'see-plans')) === 'Upgrade plan')
  ok('a member of a team is offered no plan, nor is someone signed out', act(draw({ ...plan, personal: false, role: 'member' }), 'see-plans') === undefined && act(draw({ connected: false, windows: [] }), 'see-plans') === undefined)
  {
    const gone = []; const dialog = []
    const prevDoc = globalThis.document.documentElement
    globalThis.window.location = { assign: (u) => gone.push(u) }
    globalThis.window.__KB_UPGRADE__ = { open: () => dialog.push('open') }
    const press = () => act(draw(plan), 'see-plans').props.onClick()
    globalThis.document.documentElement = { lang: 'en', getAttribute: (a) => (a === 'data-kbmob-caps' ? 'account plans signout' : null) }
    press()
    globalThis.document.documentElement = { lang: 'en', getAttribute: () => null }
    press()
    ok('« Upgrade plan » opens the app\'s own plans screen where the app lists one, the Upgrade dialog elsewhere', gone.join() === 'kybernos://plans' && dialog.join() === 'open', gone.join() + ' | ' + dialog.join())
    globalThis.document.documentElement = prevDoc
    delete globalThis.window.__KB_UPGRADE__; delete globalThis.window.location
  }

  // tab 1: the windows and the money
  const asked = []
  const tab1 = (p) => T.PlanTab({ plan: p, openWindow: (w) => asked.push(w.seconds) })
  const one = tab1(plan)
  const cards = walk(one).filter((n) => n.props && n.props['data-act'] === 'open-window')
  ok('5 hours and 7 days first, with their share left; 24 hours and 30 days stay in the details while there is room', cards.length === 2 && /5-hour window\s+Used up/.test(text(cards[0])) && /7-day window\s+60% left/.test(text(cards[1])), cards.map(text).join(' | '))
  ok('a longer window comes to the front once it is close or used up; a team’s shared one always', T.frontWindows([win(18000, 10), win(86400, 10), win(2592000, 80), win(604800, 5, { kind: 'pool' })]).map((w) => w.seconds + w.kind).join() === '18000member,2592000member,604800pool')
  ok('a plan with neither of the two shows all it has', T.frontWindows([win(86400, 10)]).length === 1)
  ok('the used-up window says when it opens again, as a local date and time; the other says no time', /Opens again [A-Z][a-z]{2} \d{1,2}, 2:39\sPM/.test(text(cards[0])) && walk(cards[1]).every((n) => !n.props || n.props['data-kb'] !== 'kybernos-usage-when'))
  ok('…and its bar is red, the other one is not', cards.map((c) => walk(c).find((n) => n.props && /\bkbus-meter\b/.test(n.props.className || '')).props.className.trim()).join('|') === 'kbus-meter err|kbus-meter')
  cards[1].props.onClick()
  ok('a window opens its own details', asked.join() === '604800')
  ok('the added budget in dollars with « Add budget », the free one as a share', text(kb(one, 'kybernos-usage-added')).includes('$12.40') && act(kb(one, 'kybernos-usage-added'), 'buy-credits') !== undefined && /40% left/.test(text(kb(one, 'kybernos-usage-gift'))))
  const zero = { ...plan, beside: { gift: null, added: 0 } }
  ok('no added budget: « None », never « $0.00 », and no free line (UX-08)', kb(tab1(zero), 'kybernos-usage-added') === undefined && /None/.test(text(kb(tab1(zero), 'kybernos-usage-no-added'))) && !/\$0/.test(text(tab1(zero))) && kb(tab1(zero), 'kybernos-usage-gift') === undefined)
  ok('…but a blocked payment says its « $0.00 »', /\$0\.00/.test(text(kb(tab1({ ...zero, blocked: true }), 'kybernos-usage-added'))))
  ok('a balance the server did not give is not said to be none', /—/.test(text(kb(tab1({ ...plan, beside: null }), 'kybernos-usage-no-added'))))
  const member = tab1({ ...plan, personal: false, role: 'member' })
  ok('a member of a team is told who to ask, and cannot add budget', /Ask an admin of your team/.test(text(member)) && act(member, 'buy-credits') === undefined)
  const near = tab1({ ...plan, windows: [win(18000, 88), win(604800, 40)] })
  ok('close to a limit, a line says so with the way to add budget', walk(near).some((n) => n.props && n.props.className === 'kbus-banner' && /88% of your 5 h window is used/.test(text(n)) && act(n, 'buy-credits') !== undefined) && !walk(one).some((n) => n.props && n.props.className === 'kbus-banner'))
  ok('what the plan limits is behind the (i), not on the page', /Your plan limits Kybernos models only/.test(infos(one)) && /Updated just now/.test(infos(one)) && !/Your plan limits/.test(text(one)))
  ok('signed out: the way to sign in', /Sign in to a Kybernos account/.test(text(tab1({ connected: false, windows: [] }))) && act(tab1({ connected: false, windows: [] }), 'sign-in') !== undefined)
  ok('no answer from the server, and still reading: both are said', /not answering/.test(text(tab1(null))) && /Reading/.test(text(tab1(undefined))))

  // the details of a window
  const daily = [{ day: '2026-12-24', models: { 'kybernos/pro': { u: 1e6, o: 0, cr: 0, cw: 0 } } }, { day: '2026-12-25', models: { 'kybernos/pro': { u: 3e6, o: 0, cr: 0, cw: 0 }, 'deepseek/v4': { u: 1e6, o: 0, cr: 0, cw: 0 }, 'acme/x': { u: 5e5, o: 0, cr: 0, cw: 0 }, 'ollama/q': { u: 1e5, o: 0, cr: 0, cw: 0 } } }]
  const models = { 'kybernos/pro': { u: 4e6, o: 0, cr: 0, cw: 0 }, 'deepseek/v4': { u: 1e6, o: 0, cr: 0, cw: 0 }, 'acme/x': { u: 5e5, o: 0, cr: 0, cw: 0 }, 'ollama/q': { u: 1e5, o: 0, cr: 0, cw: 0 } }
  const prices = { 'deepseek/v4': { in: 2, out: 2, cr: null, cw: null } }
  const summary = { period: { to: '2026-12-25' }, daily, models, before: { 'deepseek/v4': { u: 7e6, o: 0, cr: 0, cw: 0 } }, since: '2026-12-01' }
  const details = (use) => T.WindowSheet({ w: plan.windows[2], plan, summary, use, period: '7', setPeriod () {}, retry () {}, onClose () {} })
  const sheet = details(T.planUse({ daily, models }))
  ok('the details: the share used, the Kybernos models by day and by model, and the other limits', sheet.props.title === '7-day window' && /40% used/.test(text(sheet)) && /pro\s+4\sM/.test(text(kb(sheet, 'kybernos-usage-plan-list'))) && !/v4/.test(text(kb(sheet, 'kybernos-usage-plan-list'))) && /24-hour window\s+70% left\s+30-day window\s+88% left/.test(text(kb(sheet, 'kybernos-usage-other-limits'))), text(sheet))
  ok('…with the rolling note behind the (i), and a plain word when no Kybernos model was called', /Rolling windows/.test(infos(sheet)) && kb(details(T.planUse({})), 'kybernos-usage-plan-empty') !== undefined)

  // tab 2: the person's own keys
  const own = (over = {}) => T.OwnTab({ summary, agg: T.aggregate({ daily, models }, prices), period: '7', setPeriod () {}, budget: { usd: '50', alert: true }, used: 0.4, editBudget () {}, retry () {}, ...over })
  const two = own()
  const list = text(kb(two, 'kybernos-usage-list'))
  ok('own keys: a price, « price unknown », « free », and no plan model among them', /v4.*\$2\.00/.test(list) && /price unknown/.test(list) && /free/.test(list) && !/pro/.test(list), list)
  ok('what is not counted, what came before and since when are behind the (i)', /without a price/.test(infos(two)) && /7\sM tokens had already been used/.test(infos(two)) && /Measured since 2026-12-01/.test(infos(two)) && !/Measured since/.test(text(two)))
  ok('the monthly budget: its amount, the share used, Edit', /\$50\.00 a month\s+40% used\s+Edit/.test(text(kb(two, 'kybernos-usage-budget'))), text(kb(two, 'kybernos-usage-budget')))
  ok('…None and « Set a budget » without one', /None\s+Set a budget/.test(text(kb(own({ budget: { usd: '', alert: true }, used: null }), 'kybernos-usage-budget'))))
  const none = own({ agg: T.aggregate({ daily: [], models: {} }, {}) })
  ok('no use of a key: said so, and the budget can still be set', kb(none, 'kybernos-usage-empty') !== undefined && act(none, 'edit-budget') !== undefined)
  const retried = []
  act(own({ summary: null, retry: () => retried.push(1) }), 'retry').props.onClick()
  ok('a ledger that cannot be read offers to try again', retried.length === 1)
  const form = T.BudgetSheet({ budget: { usd: '50', alert: false }, save: async () => true, onClose () {} })
  ok('the budget dialog: the amount, the warning at 80%, Save', walk(form).some((n) => n.props && n.props.id === 'kbus-budget' && n.props.value === '50') && act(form, 'alert').props['aria-checked'] === 'false' && act(form, 'save-budget') !== undefined)

  // tab 3: the chats
  const chats = { sessions: [{ id: 'a1', title: 'Offer', models: { 'kybernos/pro': models['kybernos/pro'], 'deepseek/v4': models['deepseek/v4'] } }, { id: 'b123456789', title: '', models: { 'kybernos/pro': models['kybernos/pro'] } }, { id: 'c1', title: 'Local', models: { 'ollama/q': models['ollama/q'] } }, { id: 'd1', title: 'Odd', models: { 'acme/x': models['acme/x'] } }] }
  const three = T.ChatsTab({ chats, prices, period: '7', setPeriod () {}, retry () {} })
  ok('chats: what each cost on the person’s keys, or on the plan, free, price unknown', /Offer.*\$2\.00.*b1234567.*on the plan.*Local.*free.*Odd.*price unknown/.test(text(kb(three, 'kybernos-usage-chats')).replace(/\s+/g, ' ')), text(three))
  ok('no chat in the period: said so', /No chat in this period/.test(text(T.ChatsTab({ chats: { sessions: [] }, prices, period: 'today', setPeriod () {}, retry () {} }))))
  Object.assign(T.planStore, kept)
  globalThis.window.__KB_LANG_RESOLVE__ = prevLang
}
// WP-07 (A2-25): the French of the page speaks « tu », like the first-run wizard.
{
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
  ok('no « vous », « votre », « vos » in the page', !/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(code))
  const help = JSON.parse(readFileSync(join(here, 'help.json'), 'utf8'))
  const frs = [help.what.fr, ...help.steps.map((x) => x.fr), help.good && help.good.fr].filter(Boolean)
  ok('…nor in the French help', frs.length >= 4 && !frs.some((t) => /(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(t) || /(?<![A-Za-zÀ-ÿ])(?!chez|assez)[a-zà-ÿ]{3,}ez(?![A-Za-zÀ-ÿ])/i.test(t)))
}

// ── the limit strip (mockup 1): thresholds, the window that counts, the next level, the cross, the drawing ───────────────────────────
{
  const prevLang = globalThis.window.__KB_LANG_RESOLVE__
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'fr'
  const prevStorage = globalThis.window.localStorage
  const find = (node, test, out = []) => {
    if (node === null || typeof node !== 'object') return out
    if (test(node)) out.push(node)
    const kids = node.kids || []
    for (const c of Array.isArray(kids) ? kids.flat() : [kids]) find(c, test, out)
    return out
  }
  const text = (n) => (n === null || n === undefined || n === false ? '' : typeof n !== 'object' ? String(n) : (n.kids || []).flat().map(text).join(' '))
  const hook = (el, kb) => find(el, (n) => n.props && n.props['data-kb'] === kb)
  const NOW = Date.parse('2026-10-22T10:00:00.000Z')
  const server = new Date(NOW).toISOString()
  const view = (secs, pct, extra = {}) => T.windowView({ kind: 'member', window_seconds: secs, used_percent: pct, exhausted: false, resets_at: null, ...extra }, server)
  const usedUp = (secs, hours) => view(secs, 100, { exhausted: true, resets_at: new Date(NOW + hours * 3600000).toISOString() })

  // the windows as the strip reads them
  ok('window: short names for a sentence', view(18000, 10).short === '5 h' && view(86400, 10).short === '24 h' && view(604800, 10).short === '7 jours' && view(2592000, 10).short === '30 jours', [18000, 86400, 604800, 2592000].map((x) => view(x, 1).short).join('|'))
  ok('window: a used-up one carries its time of return on this computer\'s clock, the others none', (() => { const u = usedUp(18000, 3); return u.exhausted === true && Math.abs(u.backAt - (Date.now() + 3 * 3600000)) < 2000 && view(18000, 80).backAt === null })())

  // the window that counts
  const mixed = [view(18000, 40), view(86400, 90), view(604800, 90)]
  ok('binding: with none used up, the busiest, the longer one on a tie', T.bindingWindow(mixed).seconds === 604800 && T.bindingWindow([view(18000, 10)]).seconds === 18000)
  ok('binding: used-up windows beat a busier one, and the one that opens LAST counts', T.bindingWindow([view(18000, 99), usedUp(18000, 2), usedUp(86400, 9)]).seconds === 86400)
  ok('binding: nothing to read', T.bindingWindow([]) === null && T.bindingWindow(null) === null)

  // the three states
  const planOf = (windows, extra = {}) => ({ connected: true, name: 'Free', usd: null, blocked: false, noPlan: false, personal: true, role: 'owner', workspaceId: 'w1', spacePlan: { key: 'free', label: 'Free' }, windows, ...extra })
  ok('state: under 75 % there is nothing to say', T.limitState(planOf([view(18000, 74)])) === 'ok')
  ok('state: 75 % is near, 99 % too', T.limitState(planOf([view(18000, 75)])) === 'near' && T.limitState(planOf([view(18000, 99)])) === 'near')
  ok('state: out only when the server says the window is used up (100 % that a top-up still lets through is near)', T.limitState(planOf([usedUp(18000, 3)])) === 'out' && T.limitState(planOf([view(18000, 100)])) === 'near')
  ok('state: signed out, no plan, a blocked payment, no figure, junk: null (the footer and the notice speak for those)',
    T.limitState({ connected: false, windows: [] }) === null && T.limitState(planOf([view(18000, 90)], { noPlan: true })) === null && T.limitState(planOf([view(18000, 90)], { blocked: true })) === null
    && T.limitState(planOf([])) === null && T.limitState(null) === null && T.limitState(undefined) === null)

  // the time of return, in words
  {
    const at = (y, m, d, h, mi) => new Date(y, m, d, h, mi).getTime()
    const now = at(2026, 9, 22, 22, 0)
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'fr'
    const at1 = at(2026, 11, 12, 14, 30)
    const fr = new Date(at1).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
    ok('when, French: a local date and a 24-hour time', T.whenAt(at1).date === fr && T.whenAt(at1).time === '14:30', JSON.stringify(T.whenAt(at1)))
    { const t = T.backSentence({ backAt: at(2026, 11, 14, 3, 30) }); ok('sentence, French: an early hour keeps its two digits (« 03:30 », not « 3:30 »)', /à 03:30\.$/.test(t || ''), t) }
    ok('sentence, French: the date and the time, and nothing without a time', T.backSentence({ backAt: at1 }) === 'Retour le ' + fr + ' à 14:30.' && T.backSentence({ backAt: null }) === null && T.backSentence(null) === null, T.backSentence({ backAt: at1 }))
    ok('renews, French: used up, at 100 % on a top-up, oldest use dropping out, nothing', T.whenSentence({ pct: 100, exhausted: true, backAt: at1 }) === 'Rouvre le ' + fr + ' à 14:30'
      && T.whenSentence({ pct: 100, exhausted: false, lifted: true, backAt: at1 }) === 'Repasse sous 100\u00a0% le ' + fr + ' à 14:30'
      && T.whenSentence({ pct: 40, backAt: null, releaseAt: at1 }) === 'Se libère en partie le ' + fr + ' à 14:30'
      && T.whenSentence({ pct: 0, backAt: null, releaseAt: at1 }) === null && T.whenSentence({ pct: 40, backAt: null, releaseAt: null }) === null && T.whenSentence({ empty: true, backAt: at1 }) === null && T.whenSentence(null) === null)
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
    ok('sentence, English: « Dec 12, 2:30 PM »', /^Back Dec 12, 2:30\sPM\.$/.test(T.backSentence({ backAt: at1 })) && /^Back under 100% Dec 12, 2:30\sPM$/.test(T.whenSentence({ pct: 100, lifted: true, backAt: at1 })), T.backSentence({ backAt: at1 }))
    const list = JSON.stringify(T.LimitRows({ windows: [{ label: '7 days', pct: 100, exhausted: false, lifted: true, backAt: at1, releaseAt: null }, { label: '5 h', pct: 20, backAt: null, releaseAt: null }] }))
    ok('rows: the renew line sits under its window, only where there is a time', list.split('kybernos-usage-when').length === 2 && /Back under 100%/.test(list), list)
    globalThis.window.__KB_LANG_RESOLVE__ = prevLang
  }

  // a window of nothing (a limit of zero): told in words, never as a share used, and nothing to wait for
  {
    const nothing = view(2592000, 100, { exhausted: true, empty: true })
    const onCredit = view(2592000, 100, { empty: true, lifted: true })
    ok('empty: the window carries it, and whether a team\'s cap set it', nothing.empty === true && nothing.cap === false && view(86400, 100, { exhausted: true, empty: true, scope: 'team' }).cap === true && view(18000, 10).empty === false)
    ok('empty: refused calls are named by it, before a window that will open again', T.bindingWindow([usedUp(18000, 3), nothing]).empty === true && T.limitState(planOf([nothing])) === 'out')
    ok('empty: paid from the credit, there is nothing to warn about', T.limitState(planOf([onCredit])) === null && T.bindingWindow([onCredit]) === null && T.limitState(planOf([onCredit, view(18000, 40)])) === 'ok')
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'fr'
    const strip = (() => { T.planStore.value = planOf([nothing]); T.pitchStore.value = null; return T.LimitStrip({ useProjection: (k) => (k === 'modelSelection' ? { lastUsed: { provider: 'kybernos', model: 'glm' } } : undefined) }) })()
    const flat = (n) => (n === null || n === undefined || n === false ? '' : typeof n !== 'object' ? String(n) : (n.kids || []).flat().map(flat).join(' '))
    ok('empty: the strip says the plan has no allowance, never « used up » nor a time of return', strip !== null && /Ton plan n’a pas de quota propre\./.test(flat(strip)) && !/épuisée|Retour/.test(flat(strip)), flat(strip))
    const list = JSON.stringify(T.LimitRows({ windows: [nothing, view(18000, 40)] }))
    ok('empty: the list says « aucun quota » for it and draws one bar only, for the other window', list.includes('aucun quota') && !list.includes('100') && list.split('kybernos-usage-window').length === 2, list)
    ok('empty: nothing is said of older use dropping out when no window can fill, and it stays when one does', T.RollingNote({ windows: [nothing] }) === null && T.RollingNote({ windows: [onCredit, nothing] }) === null
      && /glissantes/.test(flat(T.RollingNote({ windows: [nothing, view(18000, 40)] }))) && /glissantes/.test(flat(T.RollingNote({ windows: [] }))) && src.split('h(RollingNote, ').length === 2 && /rollingShown\(plan\.windows\) \? ' ' \+ L\('rolling'\)/.test(src))
    T.planStore.value = undefined; T.pitchStore.value = undefined
    globalThis.window.__KB_LANG_RESOLVE__ = prevLang
  }

  // the next level of the plan comes from the cloud bundle (`window.__KB_UPGRADE__.pitch()`, tested there); the strip only words it
  const plus = { name: 'Plus', key: 'solo', price: '19 $', monthPrice: '24 $', yearly: true, times: 20, credits: 20000, fromCredits: 1000, alwaysOn: true, amount: 19, monthAmount: 24, currency: 'USD' }
  {
    delete globalThis.window.__KB_UPGRADE__
    T.pitchStore.value = undefined
    ok('no cloud bundle: no offer, nothing throws', (() => { try { T.LimitStrip({ useProjection: () => undefined }); return true } catch (e) { return false } })())
  }

  // the cross: hidden until the window has room again
  {
    const store = {}
    globalThis.window.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v) } }
    ok('cross: not hidden to start with', T.isHidden(18000) === false)
    T.hide(18000)
    ok('cross: hidden for that window only, and kept in this browser', T.isHidden(18000) === true && T.isHidden(86400) === false && /18000/.test(store['kybernos-usage:limit-hidden'] || ''))
    T.forgetHidden([view(18000, 80), view(86400, 10)])
    ok('cross: a window still near keeps it', T.isHidden(18000) === true)
    T.forgetHidden([view(18000, 60)])
    ok('cross: the window gone back under 75 % earns its line back', T.isHidden(18000) === false && !/18000/.test(store['kybernos-usage:limit-hidden'] || ''))
    globalThis.window.localStorage = { getItem () { throw new Error('refused') }, setItem () { throw new Error('refused') } }
    T.hide(604800)
    ok('cross: storage refused, the memory copy still hides it', T.isHidden(604800) === true)
    T.forgetHidden([view(604800, 10)])
    ok('cross: …and forgets it', T.isHidden(604800) === false)
    globalThis.window.localStorage = prevStorage
  }

  // the drawing
  {
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'fr'
    const onPlan = { useProjection: (k) => (k === 'modelSelection' ? { lastUsed: { provider: 'kybernos', model: 'glm' } } : undefined) }
    const ownKey = { useProjection: (k) => (k === 'modelSelection' ? { lastUsed: { provider: 'deepseek', model: 'pro' } } : undefined) }
    const draw = (props, plan, offer) => { T.planStore.value = plan; T.pitchStore.value = offer; return T.LimitStrip(props) }
    ok('strip: nothing before the plan is read, nothing under 75 %, nothing on a key of one\'s own', draw(onPlan, undefined, plus) === null && draw(onPlan, planOf([view(18000, 50)]), plus) === null && draw(ownKey, planOf([usedUp(18000, 3)]), plus) === null)

    const near = draw(onPlan, planOf([view(18000, 78), view(86400, 20)]), plus)
    const nearText = text(near).replace(/ /g, ' ')
    ok('strip, 75 % and over: one line that names the window and what the next level gives', near !== null && near.props['data-state'] === 'near' && nearText.includes('78 % de ta fenêtre de 5 h est utilisée.') && nearText.includes('Plus donne 20 fois plus.'), nearText)
    ok('strip, near: « See the plans » and a named cross', hook(near, 'limit-plans').length === 1 && hook(near, 'limit-plans')[0].kids.join('') === 'Voir les plans' && hook(near, 'limit-hide').length === 1 && /Masquer/.test(hook(near, 'limit-hide')[0].props['aria-label']))
    ok('strip, near: it is a polite status, not an alert', near.props.role === 'status')
    ok('strip, near, no offer yet: the line alone, no button that leads nowhere', hook(draw(onPlan, planOf([view(18000, 78)]), undefined), 'limit-plans').length === 0)
    ok('strip, near, top plan (the cloud bundle offers nothing): the line alone', hook(draw(onPlan, planOf([view(18000, 78)], { spacePlan: { key: 'studio', label: 'Pro' } }), null), 'limit-plans').length === 0)
    ok('strip, near, a member of a team: the line, nothing to buy', (() => { const e = draw(onPlan, planOf([view(18000, 78)], { personal: false, role: 'member' }), plus); return e !== null && hook(e, 'limit-plans').length === 0 && !/donne/.test(text(e)) })())
    T.hide(18000)
    ok('strip, near, after the cross: gone', draw(onPlan, planOf([view(18000, 78)]), plus) === null)
    T.forgetHidden([view(18000, 10)])

    const out = draw(onPlan, planOf([usedUp(18000, 3), view(86400, 60), view(604800, 20), view(2592000, 7)]), plus)
    const outText = text(out).replace(/ /g, ' ')
    ok('strip, used up: says which window and when it opens again', out !== null && out.props['data-state'] === 'out' && outText.includes('Ta fenêtre de 5 h est épuisée.') && /Retour le \d{1,2} [^ ]+ à \d\d:\d\d\./.test(outText), outText)
    ok('strip, used up: the next level with its price and the multiple, and a key of one\'s own', hook(out, 'limit-upgrade').length === 1 && /Passer à Plus/.test(text(hook(out, 'limit-upgrade')[0]))
      && /19 \$ par mois, facturé à l’année · 20 fois plus/.test(text(hook(out, 'limit-upgrade')[0])) && hook(out, 'limit-own').length === 1, text(hook(out, 'limit-upgrade')[0] || {}))
    ok('strip, used up: the four windows are handed to the list, the used-up one with its time of return', (() => { const rows = find(out, (n) => n.props && Array.isArray(n.props.windows))[0]; return rows !== undefined && rows.props.windows.length === 4 && rows.props.windows.filter((w) => typeof w.backAt === 'number').length === 1 && rows.props.windows.map((w) => w.label).join('|') === '5 h|24 h|7 jours|30 jours' })())
    ok('strip, used up: the primary path comes first', (() => { const paths = find(out, (n) => n.props && n.props.className === 'kbus-paths')[0]; return paths !== undefined && paths.kids.flat().filter(Boolean)[0].props['data-kb'] === 'limit-upgrade' })())
    const asked = draw(onPlan, planOf([usedUp(18000, 3)], { personal: false, role: 'member' }), plus)
    ok('strip, used up, a member of a team: who to ask, no buy button, still the way to a key of one\'s own', hook(asked, 'limit-upgrade').length === 0 && hook(asked, 'limit-ask').length === 1 && hook(asked, 'limit-own').length === 1)
    const noCat = draw(onPlan, planOf([usedUp(18000, 3)]), undefined)
    ok('strip, used up, no offer: the way on that needs no price is still there', hook(noCat, 'limit-upgrade').length === 0 && hook(noCat, 'limit-own').length === 1)
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
    const enOut = draw(onPlan, planOf([usedUp(18000, 3)]), { ...plus, price: '$19' }) // the cloud bundle words the price in the UI language
    ok('strip, English', /Your 5 h window is used up\./.test(text(enOut)) && /Switch to Plus/.test(text(enOut)) && /Use my own key or a free model/.test(text(enOut)) && /\$19 a month, billed yearly · 20 times more/.test(text(enOut)), text(enOut))
    T.planStore.value = undefined; T.pitchStore.value = undefined
  }
  globalThis.window.__KB_LANG_RESOLVE__ = prevLang

  // the end of a turn and the buttons, read from the source (effects do not run in this stub)
  ok('the end of a turn asks the footer\'s meter to read again, after the counters have stopped moving', /dispatchEvent\(new Event\('kybernos-cloud:quota-read'\)\)/.test(src) && T.TURN_SETTLE_MS >= 1000 && T.TURN_SETTLE_MS <= 5000)
  ok('the plan is read again when the footer or a refused call says so', /addEventListener\('kybernos-cloud:quota-read'/.test(src))
  ok('the buttons reach the Upgrade dialog and Settings through the seams the cloud bundle owns, with a fallback', /__KB_UPGRADE__/.test(src) && /u\.settings\(\)/.test(src) && /__kbOpenDshSettings/.test(src))
  ok('the strip takes a line of its own in the dock', /\[data-composer-dock\]:has\(\.kbus-strip\)\{flex-wrap:wrap\}/.test(T.CSS))
}

// Inline session section: no viewport-positioned usage dialog.
{
  ok('usage is inline and does not create a portal', T.CSS.includes('.kbus-inline') && !T.CSS.includes('.kbus-pop') && !src.includes('createPortal'))
  ok('usage card rows wrap cleanly instead of overflowing horizontally', /\.kbus-r\{[^}]*flex-wrap:wrap/.test(T.CSS) && /\.kbus-r\{[^}]*min-width:0/.test(T.CSS))
  // 2026-12-09: on a free Kybernos model the chip read 100 % in red and the strip said the window was used up, while the model kept answering.
  const fr = T.freeIdsOf({ ok: true, state: { models: { prices: { 'muse-ember-1.1': ['0.00', '0.00'], 'claude-sonnet-5.5': ['3.00', '15.00'], odd: ['0', 'x'] } } } })
  ok('the free Kybernos models are the ones priced 0/0 in the imported catalogue', fr.join() === 'muse-ember-1.1', fr.join())
  ok('a free model is known on the plan, a paid one is not, no plan is never free', T.isFreeOnPlan({ free: fr }, 'muse-ember-1.1') && !T.isFreeOnPlan({ free: fr }, 'claude-sonnet-5.5') && !T.isFreeOnPlan(null, 'muse-ember-1.1'))
  ok('a model id is said as a name', T.nameOfId('muse-ember-1.1') === 'Muse Ember 1.1')
  ok('context: DSH\'s own reading (projected tokens first), or nothing', T.contextOf({ projectedTokens: 18000, pressureTokens: 9000, contextWindow: 200000 }).percent === 9 && T.contextOf({ pressureTokens: 50000, contextWindow: 200000 }).percent === 25 && T.contextOf({ surfaceTokens: 3 }) === null && T.contextOf(undefined) === null)
}
process.exit(fail ? 1 : 0)
