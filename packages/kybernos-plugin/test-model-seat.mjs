// The composer's model seat: Kybernos first, and an honest line when the account is missing.
//
// The native picker pins DeepSeek's groups first (`orderModelProviders` in
// @deepseek-ai/dsh-client-ui-model-selection: deepseek-account 0, deepseek-official 1, everyone else 2), so a
// deployment cannot reorder it — the seat has to be held. This test plays the seat's PURE rules exactly as
// they ship (the marked block of client.js is cut out and run on its own), then pins the wiring that cannot
// be simulated without a browser: the slot, the shadowing priority, and the aria contract two other plugins
// of this repo depend on (`button[aria-label^="Select model"]`).
//
//   node packages/kybernos-plugin/test-model-seat.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}
const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')
// The seat's stylesheet is a file of its own (client.js's 4 MB cap), served by the host and inserted at start.
const seatCss = readFileSync(join(here, 'model-seat.css'), 'utf8')

const start = source.indexOf('// KB-MODELSEL-PURE-BEGIN')
const end = source.indexOf('// KB-MODELSEL-PURE-END')
assert.ok(start > 0 && end > start, 'the seat\'s pure block is marked in client.js')
const block = source.slice(start, end)
const rules = new Function(block + '\nreturn { kbSelAsleep, kbSelAutoDraft, kbSelSameList, kbSelWindowName, kbSelIn, kbSelUsage, kbSelUsageOf, kbSelLowest, kbSelFree, kbSelSplitFree, kbSelTierName, kbSelToAccept, kbSelSay, kbSelOrder, kbSelFilter, kbSelBand, kbSelEfforts, kbSelGroupName, kbSelGpuMeta, kbSelGpuModels, kbSelShellSignin, kbSelShellCap, KB_SEL_KYBERNOS, KB_SEL_GPU, kbSelReadLocalWorker: typeof kbSelReadLocalWorker === "function" ? kbSelReadLocalWorker : null, kbSelClearLocalWorker: typeof kbSelClearLocalWorker === "function" ? kbSelClearLocalWorker : null, kbSelReconcileHostWorker: typeof kbSelReconcileHostWorker === "function" ? kbSelReconcileHostWorker : null, kbSelShouldClearWorkerOnSnap: typeof kbSelShouldClearWorkerOnSnap === "function" ? kbSelShouldClearWorkerOnSnap : null, kbSelReadFavLevels, kbSelSetFavLevel, KB_SEL_FAV_LEVELS_KEY, kbSelAutoCle, kbSelSeatState, kbSelPassChips, kbSelAutoNext, KB_SEL_CHIPS, kbSelAutoPool, kbSelMemoryLocks, KB_SEL_KINDS, kbSelMakeRules, kbSelCreations, kbSelMakeFits, kbSelMakeRule, kbSelMakePool, kbSelMakeDirty, kbSelPlaceOf, kbSelPlaceNext, kbSelPlaceWrite }')()
const { kbSelFree, kbSelSplitFree, kbSelTierName, kbSelToAccept } = rules
const { kbSelOrder, kbSelFilter, kbSelBand, kbSelEfforts, kbSelGroupName, kbSelGpuMeta, kbSelGpuModels, kbSelShellSignin, kbSelShellCap, kbSelReadLocalWorker, kbSelClearLocalWorker, kbSelReconcileHostWorker, kbSelShouldClearWorkerOnSnap } = rules

const group = (id, name, models) => ({ id, name, models })
const model = (id, name, extra) => Object.assign({ id, name }, extra || {})
const DEEPSEEK = group('deepseek-official', 'DeepSeek', [model('deepseek-v4.1-flash', 'DeepSeek-V4.1-Flash'), model('deepseek-v4-pro', 'DeepSeek-V4-Pro')])
const OPENCODE = group('opencode-go', 'opencode-go', [model('hy3', 'Hy3')])
const KYBERNOS = group('kybernos', 'Kybernos Cloud', [model('kybernos/orchestrator-expert', 'Kybernos Orchestrator Expert')])

console.log('a model picked in the chat of a subtask')
{
  const { kbSelAsleep } = rules
  check('the engine\'s « temporarily unavailable » is known', kbSelAsleep({ ok: false, error: { code: 'subagent/model-selection-unavailable', message: 'x' } }) === true)
  check('a success, another refusal and no answer are not it', [{ ok: true }, { ok: false, error: { code: 'subagent/model-unavailable' } }, { ok: false }, null, undefined].every((r) => kbSelAsleep(r) === false))
  check('the main chat is woken, then the choice is sent once more', /let result = await select\(selection\)\n\s*if \(kbSelAsleep\(result\) && await wakeMain\(\)\) result = await select\(selection\)/.test(source))
}
console.log('the order: Kybernos first, the catalogue\'s order after it')
{
  const ordered = kbSelOrder([DEEPSEEK, OPENCODE, KYBERNOS])
  check('the Kybernos Cloud group comes first', ordered[0].id === 'kybernos', ordered.map((g) => g.id).join(','))
  check('the other groups keep the engine\'s order (we do not re-sort them)', ordered.slice(1).map((g) => g.id).join(',') === 'deepseek-official,opencode-go', ordered.map((g) => g.id).join(','))
  const without = kbSelOrder([DEEPSEEK, OPENCODE])
  check('no Kybernos group: the list is left exactly as it was', without.map((g) => g.id).join(',') === 'deepseek-official,opencode-go')
  check('malformed entries are dropped, never thrown on', kbSelOrder([null, 42, { id: 'x' }, DEEPSEEK]).map((g) => g.id).join(',') === 'deepseek-official')
  check('not an array → empty list', kbSelOrder(undefined).length === 0 && kbSelOrder('kybernos').length === 0)
  check('the group keeps its models (nothing is dropped)', kbSelOrder([KYBERNOS, DEEPSEEK])[1].models.length === 2)
}

console.log('the search')
{
  check('an empty query keeps everything', kbSelFilter([DEEPSEEK, OPENCODE, KYBERNOS], '   ').length === 3)
  const byName = kbSelFilter([DEEPSEEK, OPENCODE, KYBERNOS], 'haiku')
  check('a model name that matches nothing leaves nothing', byName.length === 0)
  const flash = kbSelFilter([DEEPSEEK, OPENCODE, KYBERNOS], 'flash')
  check('a model name narrows to its group and its model', flash.length === 1 && flash[0].id === 'deepseek-official' && flash[0].models.length === 1, JSON.stringify(flash.map((g) => g.id + ':' + g.models.length)))
  const byId = kbSelFilter([DEEPSEEK, OPENCODE, KYBERNOS], 'deepseek-v4-pro')
  check('a model id works too', byId.length === 1 && byId[0].models[0].id === 'deepseek-v4-pro')
  const byGroup = kbSelFilter([DEEPSEEK, OPENCODE, KYBERNOS], 'opencode')
  check('a group name keeps the whole group', byGroup.length === 1 && byGroup[0].id === 'opencode-go')
  const kb = kbSelFilter([DEEPSEEK, KYBERNOS], 'kybernos')
  check('searching Kybernos still puts its group first', kb.length >= 1 && kb[0].id === 'kybernos')
  check('the search case-folds', kbSelFilter([DEEPSEEK], 'DEEPSEEK-V4').length === 1)
  check('the filter never mutates the catalogue it is given', (() => {
    const list = [DEEPSEEK, KYBERNOS]
    const before = JSON.stringify(list)
    kbSelFilter(list, 'flash')
    return JSON.stringify(list) === before
  })())
}

console.log('the Kybernos line at the top')
{
  check('the group is there → no line, the group speaks for itself', kbSelBand([DEEPSEEK, KYBERNOS], null).kind === 'none')
  check('no account read yet → the sign-in line (never a guess)', kbSelBand([DEEPSEEK], null).kind === 'signin')
  check('not connected → sign-in', kbSelBand([DEEPSEEK], { connected: false, status: 'none' }).kind === 'signin')
  check('a revoked/ended connection → sign-in too', kbSelBand([DEEPSEEK], { connected: false, status: 'revoked' }).kind === 'signin')
  const planned = kbSelBand([DEEPSEEK], { connected: true, state: { user: { plan: 'solo-studio' } } })
  check('connected without any Kybernos model → the plan line, naming the plan', planned.kind === 'plan' && planned.plan === 'solo-studio', JSON.stringify(planned))
  const anon = kbSelBand([DEEPSEEK], { connected: true, state: { user: {} } })
  check('connected with no plan name → plan line, no invented plan', anon.kind === 'plan' && anon.plan === null)
  check('a malformed host answer never throws', kbSelBand([DEEPSEEK], { connected: true, state: 'nope' }).kind === 'plan')
  const named = kbSelBand([DEEPSEEK], { connected: true, state: { user: { plan: 'solo-studio' }, space_plan: { key: 'solo-studio', label: 'Solo Studio' } } })
  check('the line names the plan with the server\'s label for people, never with its key', named.label === 'Solo Studio' && planned.label === null && anon.label === null && /\(band\.label !== null \? ' \(' \+ band\.label \+ '\)' : ''\)/.test(source) && !/\+ band\.plan \+/.test(source), JSON.stringify(named))
}

console.log('the signed-out phone: the line says « Sign in for more models » and the button is the shell\'s own door')
{
  const APP = 'Mozilla/5.0 (iPhone) KybernosHost/0.1.0 (ios)'
  check('listed in the app\'s user agent → the shell\'s door', kbSelShellSignin(APP + ' KabyMode/1 KybernosCaps/account,plans,signin') === true && kbSelShellSignin(APP + ' KybernosCaps/signin') === true)
  check('not listed, no list, a browser that carries the words, nothing at all → the line and the button are the ones they always were', kbSelShellSignin(APP + ' KabyMode/1 KybernosCaps/account,plans') === false && kbSelShellSignin(APP + ' KabyMode/1') === false && kbSelShellSignin('Mozilla/5.0 KybernosCaps/signin') === false && kbSelShellSignin('') === false && kbSelShellSignin(undefined) === false && kbSelShellSignin(null) === false)
  check('a malformed list is not read (upper case, a stray character, a longer name)', kbSelShellSignin(APP + ' KybernosCaps/SIGNIN') === false && kbSelShellSignin(APP + ' KybernosCaps/signin;x') === false && kbSelShellSignin(APP + ' KybernosCaps/signing') === false)
  const seat = source.slice(source.indexOf('const KbModelSeat = '))
  check('only the signed-out line changes: « Sign in for more models » (the sentence below is dropped, it would say « them »), and the button opens `kybernos://signin`; connected, the band is none or the plan line, untouched', /const nativeSignin = band\.kind === 'signin' && kbSelShellSignin\(/.test(seat) && /nativeSignin \? say\(\['Connecte-toi pour plus de modèles', 'Sign in for more models'\]\)/.test(seat) && /if \(nativeSignin\) \{ try \{ window\.location\.assign\('kybernos:\/\/signin'\)/.test(seat) && /nativeSignin \? null : h\('div', \{ className: 'kbmsl-band-s' \}/.test(seat))
}

console.log('the phone: « See plans » opens the app\'s own plans screen')
{
  const APP = 'Mozilla/5.0 (iPhone) KybernosHost/0.1.0 (ios)'
  check('only inside the app, and only when the shell lists `plans`', kbSelShellCap(APP + ' KabyMode/1 KybernosCaps/account,plans,referral', 'plans') === true && kbSelShellCap(APP + ' KybernosCaps/account,referral', 'plans') === false && kbSelShellCap('Mozilla/5.0 KybernosCaps/plans', 'plans') === false && kbSelShellCap(APP, 'plans') === false && kbSelShellCap(null, 'plans') === false)
  const seat = source.slice(source.indexOf('const KbModelSeat = '))
  check('the plan line\'s button then opens `kybernos://plans` and the sentence no longer sends to the Models page; elsewhere both stay as they were', /const nativePlans = band\.kind === 'plan' && kbSelShellCap\([^\n]*'plans'\)/.test(seat) && /if \(nativePlans\) \{ try \{ window\.location\.assign\('kybernos:\/\/plans'\)/.test(seat) && /nativePlans\n\s+\? say\(\['Cette offre n’inclut pas les modèles Kybernos Cloud\.', 'This plan does not include Kybernos Cloud models\.'\]\)/.test(seat) && /kbOpenSettingsPage\(\['kybernos-models', 'models'\]\)/.test(seat))
}

console.log('reasoning levels')
{
  const withEfforts = model('reasoner', 'Reasoner', { reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'low' } })
  check('a model that takes levels exposes them in order', kbSelEfforts(withEfforts).map((e) => e.id).join(',') === 'low,high')
  check('a model without levels exposes none', kbSelEfforts(model('plain', 'Plain')).length === 0)
  check('a malformed reasoning field exposes none instead of throwing', kbSelEfforts({ id: 'x', reasoning: { efforts: [null, 3, { id: 'ok' }] } }).length === 1)
  check('no model → no levels', kbSelEfforts(null).length === 0 && kbSelEfforts(undefined).length === 0)
}

console.log('the names')
{
  check('the Kybernos route reads as its product name', kbSelGroupName({ id: 'kybernos', name: '' }, 'fr') === 'Kybernos Cloud' && kbSelGroupName({ id: 'kybernos', name: '' }, 'en') === 'Kybernos Cloud')
  check('any other group keeps the catalogue\'s name', kbSelGroupName({ id: 'opencode-go', name: 'OpenCode Go' }, 'fr') === 'OpenCode Go')
  check('a group with no name falls back to its id', kbSelGroupName({ id: 'kimi' }, 'en') === 'kimi')
  check('the private GPU route reads « Mes GPU privés » / « My private GPUs » (lot 5)', rules.KB_SEL_GPU === 'kybernos-gpu' && kbSelGroupName({ id: 'kybernos-gpu', name: 'Mon GPU' }, 'fr') === 'Mes GPU privés' && kbSelGroupName({ id: 'kybernos-gpu', name: 'My GPU' }, 'en') === 'My private GPUs')
}

console.log('the private GPU group: data preserved, selector entry hidden')
{
  check('meta reads the place and the context (« GPU A10 · 32k »)', kbSelGpuMeta({ name: 'llama-3.3-70b · GPU A10', contextWindow: 32768 }) === 'GPU A10 · 32k', kbSelGpuMeta({ name: 'llama-3.3-70b · GPU A10', contextWindow: 32768 }))
  check('meta reads a 1M context and a ctx string', kbSelGpuMeta({ name: 'qwen3-32b · Mon NAS', ctx: '128k' }) === 'Mon NAS · 128k' && kbSelGpuMeta({ contextWindow: 1048576 }) === '1M')
  check('nothing reads → no invented meta, never a throw', kbSelGpuMeta(null) === '' && kbSelGpuMeta({}) === '' && kbSelGpuMeta({ name: 'plain' }) === '')
  const gpuGroup = group('kybernos-gpu', 'Mon GPU', [model('llama-3.3-70b', 'llama-3.3-70b · GPU A10', { contextWindow: 32768 })])
  check('the private GPU route still exposes its own models', kbSelGpuModels([KYBERNOS, gpuGroup]).length === 1 && kbSelGpuModels([KYBERNOS, gpuGroup])[0].id === 'llama-3.3-70b')
  check('no GPU group (no route written) → empty', kbSelGpuModels([KYBERNOS, DEEPSEEK]).length === 0 && kbSelGpuModels(undefined).length === 0 && kbSelGpuModels([{ id: 'kybernos-gpu' }]).length === 0)
  const seat = source.slice(source.indexOf('const KbModelSeat = '), source.indexOf("'kybers: styles of the model seat'"))
  check('the models of My GPU are in the list, under their own heading (owner, 2026-12-23), with no pin or invite', seat.includes('r.owner === KB_SEL_GPU') && !/kbmsl-gpu-invite|kbSelGpuModels\(/.test(seat))
  check('V5 neither pins nor labels a Recommended row', !/kbSelPinned\(|'Recommended'|model-seat-recommended/.test(seat))
}

console.log('V5: catalogue, filters and reasoning defaults')
{
  const helpers = source.slice(start, source.indexOf('const KbModelSeat = ', end))
  const { kbSelChoices, kbSelLevels } = new Function(helpers + '\nreturn { kbSelChoices, kbSelLevels }')()
  const paid = model('anthropic/claude-haiku', 'Claude Haiku', { reasoning: {
    efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high'
  } })
  const free = model('vercel/beam-free', 'Beam')
  const groups = [group('kybernos', 'Kybernos Cloud', [free, paid]), group('kybernos-gpu', 'GPU', [model('private', 'Private')])]
  const prices = { [free.id]: ['0', '0'], [paid.id]: ['0.8', '4'] }
  const workers = [{ id: 'local', driverId: 'claude-code', label: 'Claude Code', models: [
    { id: 'haiku-high' }, { id: 'haiku-low' }, { id: 'unavailable', visible: false }
  ] }, { id: 'disabled', enabled: false, models: [{ id: 'blocked' }] }]
  const before = JSON.stringify({ groups, workers, prices })
  const isFav = (kind, owner, id) => kind === 'worker' ? owner === 'local' && id === 'haiku' : owner === 'kybernos-gpu' || (owner === 'kybernos' && id === paid.id)
  const choices = (scope = 'kybernos', filter = '', query = '') => kbSelChoices(groups, workers, prices, isFav, scope, filter, query, 'en')
  const { rows, providers, workers: available } = choices()
  check('the default view shows paid, free, then My GPU models, not active workers', rows.length === 3 && rows.every((r) => r.kind === 'llm') && rows[0].model.id === paid.id && !rows[0].free && rows[1].free && rows[2].owner === 'kybernos-gpu')
  check('the popup counts brands and visible worker models, not effort variants', providers.get('Anthropic') === 1 && available.length === 1 && available[0].worker.id === 'local' && available[0].count === 1)
  check('brand and case-insensitive search intersect', choices('kybernos', 'Anthropic', 'HAIKU').rows.length === 1 && choices('kybernos', 'Anthropic', 'Beam').rows.length === 0)
  check('provider search uses the displayed brand even when absent from the model name', choices('kybernos', '', 'anthropic').rows.length === 1)
  check('a disabled worker cannot be selected through a stale scope', choices('wk:disabled').rows.length === 0)
  const favorites = choices('fav').rows
  check('a GPU model is found by search, favorites and the provider popup', choices('kybernos', '', 'private').rows.length === 1 && favorites.some(r => r.owner === 'kybernos-gpu'))
  check('favorites span cloud and workers but never include unstarred rows', favorites.length === 3 && favorites.every((r) => r.fav) && new Set(favorites.map((r) => r.kind)).size === 2)
  const local = choices('wk:local').rows
  check('worker scope excludes cloud models and groups variants by base model', local.length === 1 && local[0].kind === 'worker' && local[0].model.id === 'haiku' && local[0].model.effortMap.high === 'haiku-high')
  const levels = kbSelLevels(rows.find((r) => r.model.id === paid.id))
  check('review preserves the API default and only its available levels', levels.map((e) => e.id).join() === 'low,high' && levels.filter((e) => e.default).map((e) => e.id).join() === 'high')
  check('worker review uses the grouped efforts in ascending order', kbSelLevels(local[0]).map((e) => e.id).join() === 'low,high')
  check('a plain model offers no invented thinking levels', kbSelLevels(rows.find((r) => r.model.id === free.id)).length === 0)
  const staleDefault = kbSelLevels({ kind: 'llm', model: { reasoning: { efforts: [{ id: 'low' }, { id: 'low' }, { id: 'high' }], defaultEffort: 'max' } } })
  check('duplicate levels and a stale default still yield one usable default', staleDefault.length === 2 && staleDefault.filter((e) => e.default).length === 1)
  check('none of the filters modifies the incoming catalogues', JSON.stringify({ groups, workers, prices }) === before)

  const handlers = source.slice(source.indexOf('const applyRow = (row, effort)'), source.indexOf('// A model Auto cannot use at all', source.indexOf('const applyRow = (row, effort)')))
  const events = []
  const kept = {}
  const make = () => new Function('kbSelLevels', 'events', 'kept', `
    const p = {}, busy = false, consent = null, KB_SEL_KYBERNOS = 'kybernos'
    const setPopup = () => {}, setUsageOpen = () => {}, setErr = () => {}, clearFilters = () => {}, setChoosing = on => { if (on) throw new Error('the list stays open') }, favLevelOf = row => kept[row.key] || '', setDraft = draft => events.push(['preview', draft.key].concat(draft.effort || []))
    const pickCloud = (model, free, effort) => events.push(['cloud', model.id, free, effort])
    const selectWorkerModel = (worker, model, effort) => events.push(['worker', worker.id, model.id, effort])
    ${handlers}
    return { chooseRow, applyRow }`)(kbSelLevels, events, kept)
  const { chooseRow, applyRow } = make()
  chooseRow(rows[0])
  check('choosing a reasoning model only previews it', events.length === 1 && events[0][0] === 'preview' && events[0][1] === rows[0].key)
  applyRow(rows[0], 'low')
  check('confirmation sends the chosen effort to the cloud gate', events.length === 2 && events[1].join() === `cloud,${paid.id},false,low`)
  chooseRow(rows[1])
  check('a model without levels is previewed too: nothing is written before Confirm', events.length === 3 && events[2].join() === `preview,${rows[1].key}`)
  applyRow(rows[1])
  check('...and a free one then goes to the consent gate', events.length === 4 && events[3].join() === `cloud,${free.id},true,`)
  chooseRow(local[0])
  applyRow(local[0], 'high')
  check('worker review commits the chosen level to the right instance', events.length === 6 && events[4][0] === 'preview' && events[5].join() === 'worker,local,haiku,high')
  kept[rows[0].key] = 'low'; chooseRow(rows[0])
  check('picking a favorite applies the level kept with it', events[6].join() === `preview,${rows[0].key},low`)
  kept[rows[0].key] = 'max'; chooseRow(rows[0])
  check('...unless the model no longer offers it', events[7].join() === `preview,${rows[0].key}`)
  check('picking a model never changes who picks', !/setWho/.test(handlers.slice(0, handlers.indexOf('const pickWho'))))
}

console.log('V5: provider menu and reasoning review')
{
  const seat = source.slice(source.indexOf('const KbModelSeat = (props) => {'), source.indexOf("'kybers: styles of the model seat'"))
  const layout = new Function(seat.slice(seat.indexOf('const layout ='), seat.indexOf('const positionMenu =')) + '\nreturn layout')()
  check('the window hangs above the composer, by its right edge, and resize keeps that anchor', (() => { const b = layout({ top: 810, right: 620 }, 1100, 1440, 900); return seat.includes('const resize = positionMenu') && b.up && b.left === 660 && b.width === 440 && b.top + b.room === 802 })())
  const card = { left: 12, right: 1070, top: 46, bottom: 139 }
  const panel = layout({ top: 100, right: 950 }, card.right, 1374, 810, 0, 0, card)
  check('a top composer: the window opens under it and leaves the footer clear', !panel.up && panel.left + panel.width === card.right && panel.top === 147 && panel.top + panel.room <= 800)
  const narrow = layout(null, 860, 1440, 900, 0, 0, { left: 320, right: 860, top: 760, bottom: 880 }, 580)
  check('« Who does what? » is wider, never wider than the chat of a split desktop', narrow.left === 320 && narrow.width === 540 && narrow.top + narrow.room === 752 && seat.includes("closest('[data-composer-card]')"))
  check('selection scrolls only the list, not the surrounding page', !seat.includes('scrollIntoView(') && seat.includes('list.scrollTop += '))
  check('opening above, the window grows from its bottom edge: what is under the pointer stays there', /at\.up \? \{ top: 'auto', bottom: /.test(seat) && /maxHeight: at\.room/.test(seat))
  for (const [w, h, x, y] of [[1440, 600, 0, 0], [390, 844, 0, 0], [320, 320, 30, 240], [1024, 768, 48, 80]]) {
    check(`ten pixel gutter at ${w} by ${h} even when the trigger leaves the viewport`, [-80, h / 2, h, h + 20].every(offset => {
      const b = layout({ top: y + offset, right: x + w }, null, w, h, x, y)
      return b.left >= x + 10 && b.top >= y + 10 && b.left + b.width <= x + w - 10 && b.top + b.room <= y + h - 10
    }))
  }
  const classes = [...seat.matchAll(/className:\s*'([^']+)'/g)].flatMap((m) => m[1].split(/\s+/))
  const has = (...names) => names.every((name) => classes.includes(name))
  check('the list is drawn only where a model is being picked: not on Auto, not once one is chosen', /const listing = open && !help && !consent && \(auView \|\| \(page === null && role === 'kaby' && !full && choosing\)\)/.test(seat) && /if \(!listing\) return \{ rows: \[\]/.test(seat))
  check('« Advanced » is a switch that opens three lines, one at a time', /role: 'switch', 'aria-checked': adv/.test(seat) && /setRole\(next === role \? '' : next\)/.test(seat) && ['kaby', 'tasks', 'make'].every(id => seat.includes(`['${id}', '`)))
  check('the search bar has quiet filters, favorites and a provider popup with a way to the providers\' settings',
    has('query', 'quiet', 'filter', 'popup') && seat.includes('model-seat-search') && seat.includes('model-seat-favorites') && seat.includes('aria-expanded') && seat.includes('aria-pressed') && /kbOpenSettingsPage\(\['kybernos-models'/.test(seat))
  check('the seat draws Auto Mode itself: no row injected by the Auto plugin, which still hears a confirmed model', !seat.includes('data-show-auto') && !seat.includes('kbmsl:auto-settings') && seat.includes('kbmsl:model-confirmed') && seat.includes('kbmsl:auto-changed'))
  check('model rows keep separate pick and favorite actions', has('pick') && seat.includes('data-kbmsl-row') && seat.includes('model-seat-fav') && /chooseRow\(row\)/.test(seat))
  const levelsSrc = source.slice(source.indexOf('const KbSeatLevels = '), source.indexOf('// ── The short help'))
  check('the thinking level is one slider with a stop for each level, and Confirm stays explicit', /type: 'range'/.test(levelsSrc) && levelsSrc.includes('aria-valuetext') && /h\(KbSeatLevels, \{ levels, value: level\.id/.test(seat) && has('primary') && seat.includes('model-seat-confirm'))
  check('keyboard navigation keeps arrows, Enter, Escape and numbered shortcuts', ['ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'metaKey', 'ctrlKey'].every((key) => seat.includes(key)))
  const exits = []
  const search = {}
  const move = new Function('busy', 'consent', 'help', 'ask', 'popup', 'searchRef', 'close',
    seat.slice(seat.indexOf('const move ='), seat.indexOf('const paths =')) + '\nreturn move')(false, null, false, false, false, { current: search }, () => exits.push('trigger'))
  const tab = { key: 'Tab', target: search, preventDefault: () => exits.push('prevented') }
  move(tab)
  move({ ...tab, shiftKey: true, target: {} })
  check('Tab within the menu keeps native focus traversal', exits.length === 0)
  move({ ...tab, shiftKey: true })
  check('Shift+Tab from search dismisses the menu and focuses its trigger', exits.join() === 'prevented,trigger')
  const blur = seat.match(/className: 'kbmsl', ref: rootRef, onBlur: ([a-zA-Z]+) /)?.[1]
  const changes = []
  if (blur) {
    const dismiss = new Function('open', 'closeRef', seat.slice(seat.indexOf('const ' + blur + ' ='), seat.indexOf('const move =')) + '\nreturn ' + blur)(true, { current: () => changes.push(false) })
    const currentTarget = { contains: target => target === search }
    for (const relatedTarget of [search, null]) dismiss({ currentTarget, relatedTarget })
    check('internal focus and disappearing controls do not dismiss the menu', changes.length === 0)
    dismiss({ currentTarget, relatedTarget: {} })
  }
  check('focus leaving the seat closes it, or asks when something is not confirmed', changes.length === 1 && changes[0] === false)
}

console.log('the wiring (read from the shipped source)')
{
  const seat = source.slice(source.indexOf('const KbModelSeat = (props) => {'), source.indexOf("'kybers: styles of the model seat'"))
  check('the seat holds `conversation.input.model`', /slots\.inject\('conversation\.input\.model'/.test(seat))
  check('it shadows the shipped picker with the lowest priority (the documented mechanism)', /name: 'conversation\.input\.model', id: 'kybernos-model-seat', priority: -1/.test(seat))
  check('it never registers when the engine has no modelDirectories (the native picker then keeps its place)', /ctx\.inject\(\['slots', 'modelDirectories'(?:, 'remote\.session')?\]/.test(seat) && /typeof models\.directoryFor !== 'function'\) return/.test(seat))
  check('the session id comes from the slot\'s own inject hook, not from the owner props (measured)', /inject: \(sessionId\) =>/.test(seat) && /models\.directoryFor\(sessionId\)/.test(seat))
  check('the slot permission is declared (plugin.json)', readFileSync(join(here, 'plugin.json'), 'utf8').includes('"ui.slot:conversation.input.model"'))
  check('the engine plugin that provides modelDirectories is injected before this one', readFileSync(join(here, 'package.json'), 'utf8').includes('"@deepseek-ai/dsh-client-ui-model-selection"'))
  check('it selects through the engine\'s directory, never through a second read', /dir\.select\(/.test(seat) && /store\.subscribe\(/.test(seat))
  check('the aria starts with "Select model" and carries the current model (kybernos-auto and kybernos-sessions read it)', /'Select model, current ' \+ currentName/.test(seat) && /: 'Select model'/.test(seat))
  check('the Kybernos account state is read lazily, once, when the menu opens', /if \(open !== true \|\| cloud !== null\) return undefined/.test(seat) && /fetch\('\/kybernos-cloud\/status'/.test(seat))
  check('the sign-in button opens Settings ON the models page (the Kybernos Cloud card lives there)', /kbOpenSettingsPage\(\['kybernos-models', 'models'\]\)/.test(seat))
  check('the seat draws no model list of its own: no provider endpoint is called', /fetch\('\/kybernos-models(?!\/plan-limits)/.test(seat) === false && /modelCatalog/.test(seat) === false)
  check('the search field takes the focus on open only where there is no touch screen (a phone\'s keyboard would cover half of the list)', (() => {
    const at = seat.indexOf('searchRef.current.focus({ preventScroll: true })')
    const before = seat.slice(Math.max(0, at - 420), at)
    return at > 0 && /pointer: coarse/.test(before) && /if \(touch === true\) return/.test(before)
  })())
  check('the pill says who picks: Auto Mode in the accent colour, the tasks on Auto; the same model for both goes without saying', /'data-who': hasAuto \? baseMode : undefined/.test(seat) && seat.includes("'Tasks: Auto'") && !seat.includes('orchestrator + tasks') && /\.kbmsl-trigger\[data-who=all\],\.kbmsl-tasks\.hot\{color:/.test(seatCss) && !/data-kb-auto/.test(seatCss))
  check('its styles are inserted under their own prefix', /\.kbmsl-trigger\{/.test(seatCss) && /'kybers: styles of the model seat'/.test(source) && source.indexOf("fetch('/kybernos-technique/model-seat.css'") > 0 && /'\/kybernos-technique\/model-seat\.css': \['model-seat\.css'/.test(readFileSync(join(here, 'index.js'), 'utf8')))
  check('every visible string has a French AND an English row', (() => {
    // A row is `say(['fr', 'en'])`: exactly one separator between two quoted texts (a comma INSIDE a
    // sentence, as in « Kybernos Cloud, avec ton abonnement », is not a separator).
    const rows = seat.match(/say\(\[[^\]]*\]\)/g) || []
    return rows.length >= 8 && rows.every((r) => r.split("', '").length === 2)
  })())
  check('DSH-06: slot inject passes sessionId so active-worker bindings are session-scoped', /inject: \(sessionId\) =>[\s\S]{0,220}sessionId:/.test(seat))
  check('DSH-06: switching to a normal model awaits clearing active-worker on the host', /await commitWorkerSel\(null\)/.test(seat))
  check('DSH-06: P1#1 mount reconciles from host GET /kybernos-workers/active-worker and never blindly POSTs localStorage on mount',
    /fetch\('\/kybernos-workers\/active-worker',\s*\{\s*cache:\s*'no-store'/.test(seat)
    && !/React\.useEffect\(\(\) => \{\s*syncActiveWorkerToHost\(workerSel/.test(seat))
  check('DSH-06: P1#2 commitWorkerSel passes sessionId on clear so Session B never wipes Session A',
    /syncActiveWorkerToHost\(next,\s*sessionId\)/.test(seat) && /kbSelClearLocalWorker\(window\.localStorage,\s*sessionId\)/.test(seat))
  check('DSH-06: P1#3 tracks ownPickRef and watches snap.status for external same-model re-picks',
    /ownPickRef/.test(seat) && /kbSelShouldClearWorkerOnSnap\(/.test(seat))
  check('DSH-06: selecting a worker records sessionId and baseProvider/baseModel for host mismatch detection', /baseProvider:/.test(seat) && /baseModel:/.test(seat))
}

console.log('DSH-06 pure reconciliation & isolation rules (P1#1, P1#2, P1#3, P2#2)')
{
  const makeStorage = (init = {}) => {
    const map = new Map(Object.entries(init))
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      _map: map
    }
  }
  const WORKER_A = { workerId: 'claude-code', driverId: 'claude-code', modelId: 'claude-sonnet-4-6', sessionId: 'sess-a', baseProvider: 'kybernos', baseModel: 'glm-4.7' }
  const LEGACY_WORKER = { workerId: 'claude-code', driverId: 'claude-code', modelId: 'claude-sonnet-4-6' }

  check('P2#2: kbSelReadLocalWorker rejects legacy untagged localStorage entry when sessionId is known',
    typeof kbSelReadLocalWorker === 'function'
    && kbSelReadLocalWorker(makeStorage({ 'kb.composer.workerSel.v1': JSON.stringify(LEGACY_WORKER) }), 'sess-a') === null
    && kbSelReadLocalWorker(makeStorage({ 'kb.composer.workerSel.v1': JSON.stringify(WORKER_A) }), 'sess-a')?.workerId === 'claude-code'
    && kbSelReadLocalWorker(makeStorage({ 'kb.composer.workerSel.v1': JSON.stringify(WORKER_A) }), 'sess-b') === null)

  const stKeep = makeStorage({ 'kb.composer.workerSel.v1': JSON.stringify(WORKER_A) })
  check('P1#2: kbSelClearLocalWorker in Session B preserves Session A localStorage entry',
    typeof kbSelClearLocalWorker === 'function'
    && (kbSelClearLocalWorker(stKeep, 'sess-b'), stKeep._map.has('kb.composer.workerSel.v1') === true))

  const stClear = makeStorage({ 'kb.composer.workerSel.v1': JSON.stringify(WORKER_A) })
  check('P1#2: kbSelClearLocalWorker in Session A clears Session A localStorage entry',
    typeof kbSelClearLocalWorker === 'function'
    && (kbSelClearLocalWorker(stClear, 'sess-a'), stClear._map.has('kb.composer.workerSel.v1') === false))

  check('P1#1: kbSelReconcileHostWorker clears local state when host cleared active-worker (never resurrects)',
    typeof kbSelReconcileHostWorker === 'function'
    && kbSelReconcileHostWorker(null, 'sess-a', { provider: 'kybernos', model: 'glm-4.7' }).action === 'clear-local'
    && kbSelReconcileHostWorker(WORKER_A, 'sess-b', { provider: 'kybernos', model: 'glm-4.7' }).action === 'clear-local'
    && kbSelReconcileHostWorker(WORKER_A, 'sess-a', { provider: 'kybernos', model: 'glm-4.7' }).action === 'keep'
    && kbSelReconcileHostWorker(WORKER_A, 'sess-a', { provider: 'deepseek-official', model: 'deepseek-v4-pro' }).action === 'clear-both')

  check('P1#1 & P1#3: kbSelShouldClearWorkerOnSnap clears on null->diverged baseModel AND on external snap.status==="selecting" (same-model re-pick)',
    typeof kbSelShouldClearWorkerOnSnap === 'function'
    && kbSelShouldClearWorkerOnSnap(WORKER_A, '', { status: 'ready', current: { provider: 'deepseek-official', model: 'deepseek-v4-pro' } }, false) === true
    && kbSelShouldClearWorkerOnSnap(WORKER_A, '', { status: 'ready', current: { provider: 'kybernos', model: 'glm-4.7' } }, false) === false
    && kbSelShouldClearWorkerOnSnap(WORKER_A, 'kybernos/glm-4.7', { status: 'selecting', current: { provider: 'kybernos', model: 'glm-4.7' } }, false) === true
    && kbSelShouldClearWorkerOnSnap(WORKER_A, 'kybernos/glm-4.7', { status: 'selecting', current: { provider: 'kybernos', model: 'glm-4.7' } }, true) === false)
}

console.log('the model name in the chip shows whole: it steps down from 15 to 12 px, and only then keeps the ellipsis')
{
  const fitSrc = source.slice(source.indexOf('const kbSelFitLabel = '), source.indexOf('const KbModelSeat = '))
  const fit = new Function('window', fitSrc + '\nreturn kbSelFitLabel')({ getComputedStyle: (el) => ({ fontSize: el.css + 'px' }) })
  // A fake label: its text is `perPx` wide per pixel of font size, the box is `box` wide; the inline size (set with !important) wins over the stylesheet's.
  const label = (box, perPx, css) => {
    const el = { css, inline: null, box, style: {} }
    el.style.removeProperty = (n) => { if (n === 'font-size') el.inline = null }
    el.style.setProperty = (n, v, prio) => { if (n === 'font-size' && prio === 'important') el.inline = parseFloat(v) }
    Object.defineProperty(el, 'clientWidth', { get: () => el.box })
    Object.defineProperty(el, 'scrollWidth', { get: () => Math.ceil(perPx * (el.inline !== null ? el.inline : el.css)) })
    return el
  }
  const roomy = label(200, 10.9, 15)
  check('a name that fits at 15 px is left alone (no inline size)', fit(roomy) === '' && roomy.inline === null)
  const cut = label(150, 10.9, 15)
  check('a name cut at 15 px (the phone shows 15 as ~17) steps down until it fits: 13 px here', fit(cut) === '13px' && cut.inline === 13, String(cut.inline))
  const tooLong = label(100, 10.9, 15)
  check('a name too long even at 12 px stops at 12 px and keeps the ellipsis', fit(tooLong) === '12px' && tooLong.inline === 12, String(tooLong.inline))
  const back = label(200, 10.9, 15)
  back.inline = 12
  check('a later render with room takes the inline size off again, back to the Theme\'s 15 px', fit(back) === '' && back.inline === null)
  check('no element, or a hidden one (width 0), is never touched', fit(null) === '' && fit(label(0, 10.9, 15)) === '')
  check('the size is set inline with !important so it beats the Theme\'s !important 15 px, and the label stays one line with an ellipsis', /setProperty\('font-size', s \+ 'px', 'important'\)/.test(fitSrc) && /\.kbmsl-label\{[^}]*overflow:hidden;text-overflow:ellipsis;white-space:nowrap/.test(seatCss))
}

console.log('free Cloud models: tier classification and workspace agreement before first use')
{
  check('$0 read and written is free; a price, a half price or one that does not read is not', kbSelFree(['0', '0']) && kbSelFree(['0.00', '0']) && !kbSelFree(['0', '0.5']) && !kbSelFree(['', '0']) && !kbSelFree(null) && !kbSelFree([0, 0]))
  const cloud = group('kybernos', 'Kybernos Cloud', [model('anthropic/claude-haiku', 'Claude Haiku'), model('vercel/beam-free', 'Beam'), model('vercel/nemo-free', 'Nemotron')])
  const prices = { 'anthropic/claude-haiku': ['0.8', '4'], 'vercel/beam-free': ['0', '0'], 'vercel/nemo-free': ['0', '0'] }
  const split = kbSelSplitFree([cloud, DEEPSEEK], prices)
  check('the Cloud group is cut in two, free first, then the paid ones, the other routes after', split.length === 3 && split[0].tier === 'free' && split[0].models.map((m) => m.id).join() === 'vercel/beam-free,vercel/nemo-free' && split[1].tier === 'paid' && split[1].models.length === 1 && split[2].id === 'deepseek-official', JSON.stringify(split.map((g) => [g.id, g.tier, g.models.length])))
  check('both halves keep the route id, so a pick still goes to the Kybernos route', split[0].id === 'kybernos' && split[1].id === 'kybernos')
  check('no free model: the group stays whole, with no tier', kbSelSplitFree([cloud], {})[0] === cloud)
  check('only free models: one group, no empty paid half', kbSelSplitFree([group('kybernos', 'K', [model('a', 'A')])], { a: ['0', '0'] }).length === 1)
  const pinned = Object.assign({}, cloud, { pinned: true })
  check('a pinned group (the model in use) is never cut', kbSelSplitFree([pinned], prices)[0] === pinned)
  check('the halves read « Free models · with a quota » and « Paid models · from the budget », in French too', kbSelTierName(split[0], 'en') === 'Free models · with a quota' && kbSelTierName(split[1], 'fr') === 'Modèles payants · sur le budget' && kbSelTierName(DEEPSEEK, 'fr') === '')
  const D = 'a'.repeat(64)
  const acc = { ok: true, providers: [
    { provider_id: 'vercel-gateway-retained', status: 'required', statement: 'May retain.', digest: D, models: ['vercel/beam-free'] },
    { provider_id: 'other', status: 'accepted', digest: D, models: ['vercel/beam-free'] },
    { provider_id: 'bad', status: 'required', digest: 'nope', models: ['vercel/beam-free'] },
  ] }
  check('the agreement is asked for the providers of that model still required, with a digest to send back', kbSelToAccept(acc, 'vercel/beam-free').map((x) => x.provider_id).join() === 'vercel-gateway-retained')
  check('a model no provider waits on, or an answer that does not read, asks nothing', kbSelToAccept(acc, 'vercel/nemo-free').length === 0 && kbSelToAccept(null, 'x').length === 0 && kbSelToAccept({ ok: false }, 'x').length === 0)
  check('the prices are read where the status answers them (`state.models`), the top kept for an older host', /cloud\.state\.models !== null/.test(source))
  const seat = source.slice(source.indexOf('const KbModelSeat = '), source.indexOf("'kybers: styles of the model seat'"))
  check('the seat passes the free flag and chosen level to the Cloud gate and shows the agreement checkbox', /pickCloud\([^,]+,\s*row\.free,/.test(seat) && seat.includes('model-seat-consent-ack'))
  // Play the real consent flow against a fake host. The pick must keep the original level across the prompt.
  const gate = seat.slice(seat.indexOf('const pickCloud ='), seat.indexOf('const seatConsent ='))
  const events = []
  let allowed = false
  const host = async (path, init) => {
    events.push(path)
    if (path === '/kybernos-cloud/llm/acceptances') return { json: async () => acc }
    assert.equal(path, '/kybernos-cloud/llm/accept')
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), { provider_id: 'vercel-gateway-retained', digest: D })
    return { json: async () => ({ ok: allowed }) }
  }
  // React state setters affect the next render, not the snapshot held by the running handler.
  let state = null
  const render = new Function('fetch', 'kbSelToAccept', 'pick', 'setConsent', `return (consent) => {
    const KB_SEL_KYBERNOS = 'kybernos', setBusy = () => {}, setErr = () => {}, say = row => row[1]
    ${gate}
    return { pickCloud, acceptAndPick }
  }`)(host, kbSelToAccept, (...args) => events.push(args), value => { state = value })
  await render(state).pickCloud(cloud.models[1], true, 'high')
  await render(state).acceptAndPick()
  check('no agreement or selection until the checkbox is ticked', events.length === 1 && events[0] === '/kybernos-cloud/llm/acceptances')
  state = { ...state, ack: true }
  await render(state).acceptAndPick()
  check('a rejected agreement blocks model selection', events.length === 2 && events[1] === '/kybernos-cloud/llm/accept')
  allowed = true
  await render(state).acceptAndPick()
  check('only a successful agreement applies the free model and its chosen effort', events.length === 4 && events[2] === '/kybernos-cloud/llm/accept' && events[3].join() === 'kybernos,vercel/beam-free,high')
}

console.log('a favorite keeps its thinking level (Auto Mode lot 1, 2026-12-18)')
{
  const { kbSelReadFavLevels, kbSelSetFavLevel, KB_SEL_FAV_LEVELS_KEY } = rules
  const mem = (value) => ({ getItem: (k) => (k === KB_SEL_FAV_LEVELS_KEY ? value : null) })
  check('the levels live under their own key, not in the favorites list', KB_SEL_FAV_LEVELS_KEY === 'kb.model.favoriteLevels.v1')
  check('a stored level is read back', kbSelReadFavLevels(mem(JSON.stringify({ 'llm|openai-codex|gpt-5.6-luna': 'high' })))['llm|openai-codex|gpt-5.6-luna'] === 'high')
  check('no key yet, a broken value, a list or no storage read as no level', [mem(null), mem('{oops'), mem('["llm|a|b"]'), null].every((st) => Object.keys(kbSelReadFavLevels(st)).length === 0))
  check('entries that are not « kind|owner|model » → level strings are dropped', JSON.stringify(kbSelReadFavLevels(mem(JSON.stringify({ 'llm|a|b': 'max', bad: 'high', 'llm|a|c': 3, 'llm|a|d': '' })))) === '{"llm|a|b":"max"}')
  const one = kbSelSetFavLevel({}, 'llm|a|b', 'high')
  check('starring with a level records it', one['llm|a|b'] === 'high')
  check('changing the level of a favorite replaces it', kbSelSetFavLevel(one, 'llm|a|b', 'max')['llm|a|b'] === 'max')
  check('unstarring (empty level) removes it', !('llm|a|b' in kbSelSetFavLevel(one, 'llm|a|b', '')))
  check('the same level keeps the same object (no needless write)', kbSelSetFavLevel(one, 'llm|a|b', 'high') === one)
  check('the input map is never mutated', kbSelSetFavLevel(one, 'llm|a|c', 'low') !== one && !('llm|a|c' in one))
  const many = {}
  for (let i = 0; i < 70; i += 1) many['llm|p|m' + i] = 'low'
  const capped = kbSelSetFavLevel(many, 'llm|p|new', 'high')
  check('at most 64 levels are kept, the new one always', Object.keys(capped).length === 64 && capped['llm|p|new'] === 'high')

  const seatSrc = source.slice(source.indexOf('const KbModelSeat = (props)'), source.indexOf("'kybers: the composer’s model seat (Kybernos first)'"))
  check('the favorites list is still written as plain strings (the team member picker reads it)', /window\.localStorage\.setItem\('kb\.model\.favorites\.v1', JSON\.stringify\(next\)\)/.test(seatSrc) && /const next = add \? \[key, \.\.\.favs\]/.test(seatSrc))
  check('the other reader of the favorites key keeps reading strings', /KBM_FAV_KEY = 'kb\.model\.favorites\.v1'/.test(source) && /filter\(\(x\) => typeof x === 'string'\)/.test(source))
  check('starring passes the level shown for the row, unstarring drops it', /toggleSeatFav\(row\.kind, row\.owner, row\.model\.id, ev, shownLevel \? shownLevel\.id : ''\)/.test(seatSrc) && /keepFavLevel\(key, add \? effort \|\| '' : ''\)/.test(seatSrc))
  check('a level confirmed on a favorite is kept; a level only looked at is not', !/if \(selected\.fav\) keepFavLevel\(/.test(seatSrc) && /if \(effort && isFav\(kind, owner, id\)\) keepFavLevel\(/.test(seatSrc))
  check('choosing a favorite opens on its kept level (before the session-only memory)', /favLevelOf\(selected\) \|\| effortMemory\.current\.get\(selected\.key\)/.test(seatSrc))
  check('the row reads « ★ High »: the level beside the star', /className: 'lvl' \}, favLevel\.name/.test(seatSrc) && /\.kbmsl-v5 \.star\.leveled\{/.test(seatCss))
  check('a favorite whose stored level the model does not offer shows a plain star', /const favLevel = fav \? \(here \? \[shownLevel\]\.filter\(Boolean\) : rowLevels\)\.find\(l => \(here \|\| l\.id === favLevelOf\(row\)\) && /.test(seatSrc) && /\) \|\| null : null/.test(seatSrc))
  check('...and so does a level « off » (owner, 2026-12-18: « ★ Off » read as « favorite off »)', /!\/\^\(off\|none\|minimal\)\$\/i\.test\(String\(l\.id\)\)/.test(seatSrc) && /!\/\^\(off\|none\)\$\/i\.test\(String\(l\.name\)\)/.test(seatSrc))
}

console.log('the simpler window (owner, 2026-12-28): the favorites, the phone')
{
  const seatSrc = source.slice(source.indexOf('const KbModelSeat = (props)'), source.indexOf("'kybers: the composer’s model seat (Kybernos first)'"))
  check('choosing a model folds the list: its thinking level takes its place, on a phone as on a computer', /setDraft\(kept && [^\n]*\n\s*clearFilters\(\); setChoosing\(false\)/.test(seatSrc) && !seatSrc.includes('setPhonePane') && !seatCss.includes('.review'))
  check('favorites come first and keep their place while the list is open: starring a row never moves it', /rows\.filter\(r => wasFav\[r\.key\] \?\? r\.fav\)/.test(seatSrc) && /if \(!\(key in wasFav\)\) setWasFav\(/.test(seatSrc))
  check('...a search or a filter shows the groups only', /const top = filtered \|\| query\.trim\(\) \|\| auView \? \[\]/.test(seatSrc))
  check('the level of a favorite is set under its row, and kept at once', /favOpen === key && row\.fav && rowLevels\.length > 1 \? favBox\(row, rowLevels\)/.test(seatSrc) && /onPick: id => keepFavLevel\(favKeyOf\(row\), id\)/.test(seatSrc))
  check('Confirm shows only when something changed, outside what scrolls', /!dirty \? null : h\('button', \{ type: 'button', className: 'primary', 'data-kb': 'model-seat-confirm'/.test(seatSrc) && /\.kbmsl-v5 \.confirm\{flex:none/.test(seatCss) && !/\.confirm[^{]*\{display:none/.test(seatCss))
  check('a private GPU model says where the message goes', /selected\?\.owner !== KB_SEL_GPU \? null/.test(seatSrc) && seatSrc.includes('Goes straight to your GPU.'))
  check('the phone\'s sheet takes the height the window needs', /html \.kbmsl-menu\.kbmsl-v5\[role=menu\]\{height:auto!important;max-height:94dvh!important\}/.test(seatCss))
}

console.log('the short help, played in the window')
{
  const src = source.slice(source.indexOf('const KB_SEAT_HELP = ['), source.indexOf('const KbSeatHelp = '))
  const { KB_SEAT_HELP, kbSeatHelpPlan, kbSeatHelpScene } = new Function(src + '\nreturn { KB_SEAT_HELP, kbSeatHelpPlan, kbSeatHelpScene }')()
  const plan = kbSeatHelpPlan(KB_SEAT_HELP)
  check('eight parts, 45 seconds, each one named and told in both languages', KB_SEAT_HELP.length === 8 && plan.length === 45 && KB_SEAT_HELP.every((p) => p[0].length === 2 && p[1].length === 2 && p[1].every((t) => t.length > 20)))
  check('every step falls inside its part', KB_SEAT_HELP.every((p) => p[3].every((s) => s[0] > 0 && s[0] < p[2])) && plan.steps.every((s, i, all) => i === 0 || s.at > all[i - 1].at))
  const at = (name) => kbSeatHelpScene(plan, plan.starts[KB_SEAT_HELP.findIndex((p) => p[0][1] === name)] + 0.01)
  check('it starts on Auto, and going to a part shows what the parts before it did', kbSeatHelpScene(plan, 0).auto === true && at('Filters').list === true && at('Favorites').level === 'max' && at('Advanced').fav === true && at('Confirm').part === 'make' && at('Confirm').confirm === true)
  check('playing again starts from the first scene', JSON.stringify(kbSeatHelpScene(plan, 0)) === JSON.stringify(kbSeatHelpScene(kbSeatHelpPlan(KB_SEAT_HELP), 0)) && kbSeatHelpScene(plan, 0).fav === false)
  const player = source.slice(source.indexOf('const KbSeatHelp = '), source.indexOf('// KB-MODELSEL-PURE-BEGIN'))
  check('it waits for a click where the person asked for less motion, and its copy of the window cannot be reached', /setPlays\] = React\.useState\(!calm\)/.test(player) && /className: 'hMini', inert: 'true', 'aria-hidden': true/.test(player))
}

console.log('Auto Mode in the picker: the « A » badge, Select all / Deselect all, A only, the chips (lot 2, 2026-12-18)')
{
  const { kbSelAutoCle, kbSelSeatState, kbSelPassChips, kbSelAutoNext, KB_SEL_CHIPS } = rules
  const llm = (owner, id) => ({ kind: 'llm', owner, model: { id } })
  check('a row is known to Auto Mode by « route/model »', kbSelAutoCle(llm('deepinfra', 'zai-org/GLM-5.3')) === 'deepinfra/zai-org/GLM-5.3' && kbSelAutoCle(llm('kybernos', 'vercel/beam')) === 'kybernos/vercel/beam')
  check('a worker\'s model has no key (Auto Mode does not route to workers)', kbSelAutoCle({ kind: 'worker', owner: 'codex', model: { id: 'gpt-5.2' } }) === '' && kbSelAutoCle(null) === '')
  const J = { ok: true, scope: 'all', explicite: [], whitelist: ['a/1', 'a/2', 'b/3'], max: 200, contraintes: { free: true, local: false, zdr: 'yes', europe: false }, models: [{ cle: 'a/1', free: true, europe: false }, { cle: 'b/3', zdr: true, europe: true }, null] }
  const st = kbSelSeatState(J)
  check('the Auto host\'s answer is read: scope, list, limit, constraints, facts', st.scope === 'all' && st.whitelist.length === 3 && st.max === 200 && st.contraintes.free === true && st.contraintes.zdr === false && st.flags.get('a/1').free === true && st.flags.get('b/3').europe === true && st.flags.size === 2)
  {
    // Lot 4 (2026-12-18): a #privacy rule of the memory locks the chip of what it requires, and the chip quotes the note.
    const L = rules.kbSelMemoryLocks([{ text: 'Patients: never kept', rule: { when: ['health'], require: ['zdr'] } }, { text: 'Payslips on my machines', rule: { when: ['payslip'], require: ['local', 'eu'] } }, { text: 'x', rule: null }, null])
    check('#privacy rules lock their chips: ZDR for no-retention, On my machines for local, Hosted in Europe for eu', L.zdr.length === 1 && L.zdr[0].text === 'Patients: never kept' && L.local.length === 1 && L.europe.length === 1 && L.free === undefined, L)
    check('level 2 (lot 5): the tasks follow the chat unless the routing says Auto Mode', rules.kbSelSeatState({ ok: true, whitelist: [] }).taches === 'same' && rules.kbSelSeatState({ ok: true, whitelist: [], taches: 'auto' }).taches === 'auto' && rules.kbSelSeatState({ ok: true, whitelist: [], taches: 'x' }).taches === 'same')
    check('...no rule, no lock; the seat state carries them', JSON.stringify(rules.kbSelMemoryLocks(undefined)) === '{}' && rules.kbSelSeatState({ ok: true, whitelist: [], memoire: { regles: [{ text: 'a', rule: { require: ['local_or_zdr'] } }] } }).locks.zdr.length === 1 && JSON.stringify(rules.kbSelSeatState({ ok: true, whitelist: [] }).locks) === '{}')
  }
  check('no Auto plugin (no answer, an error, a broken body): no badge, no chip', [null, { ok: false }, { ok: true }, 'x'].every((j) => kbSelSeatState(j) === null))
  check('the four chips, in order', KB_SEL_CHIPS.join() === 'free,local,zdr,europe')
  check('no chip on: every model passes, an unknown one too', kbSelPassChips(undefined, { free: false }) && kbSelPassChips({ free: false }, {}))
  check('a chip on: only the models with that fact', kbSelPassChips({ free: true }, { free: true }) && !kbSelPassChips({ free: false }, { free: true }) && !kbSelPassChips(undefined, { zdr: true }))
  check('two chips on: both facts needed', kbSelPassChips({ zdr: true, europe: true }, { zdr: true, europe: true }) && !kbSelPassChips({ zdr: true, europe: false }, { zdr: true, europe: true }))
  const all = kbSelAutoNext(st, 'toggle', 'a/2')
  check('« all models »: a click leaves one out, the scope kept (owner, 2026-12-18: 1 out of 598 was refused as a list over 200)', JSON.stringify(all.exclude) === '["a/2"]' && all.list === undefined)
  check('...a click on a left-out model lets it back in', JSON.stringify(kbSelAutoNext({ ...st, exclus: ['c/9', 'x/1'], whitelist: ['a/1'] }, 'toggle', 'x/1').exclude) === '["c/9"]')
  {
    const big = { ...st, whitelist: Array.from({ length: 598 }, (_, i) => 'p/m' + i), exclus: [] }
    check('...598 models: one A off is one model left out, never the cap', JSON.stringify(kbSelAutoNext(big, 'toggle', 'p/m7').exclude) === '["p/m7"]')
  }
  const custom = { ...st, scope: 'custom', explicite: ['a/1'] }
  check('a typed list: a click adds a model at the end', JSON.stringify(kbSelAutoNext(custom, 'toggle', 'b/3').list) === '["a/1","b/3"]')
  check('a typed list: a click on a model in it takes it out', JSON.stringify(kbSelAutoNext({ ...custom, explicite: ['a/1', 'b/3'] }, 'toggle', 'a/1').list) === '["b/3"]')
  check('the last model cannot be taken out (an empty list means every model to the router)', kbSelAutoNext(custom, 'toggle', 'a/1').error === 'empty')
  check('« Select all » adds the models shown, once each, the list\'s order kept', JSON.stringify(kbSelAutoNext(custom, 'add', ['c/4', 'a/1', 'c/4', 'd/5']).list) === '["a/1","c/4","d/5"]')
  check('« Deselect all » leaves out only the models shown', JSON.stringify(kbSelAutoNext(st, 'remove', ['a/1', 'a/2']).exclude) === '["a/1","a/2"]' && JSON.stringify(kbSelAutoNext({ ...custom, explicite: ['a/1', 'b/3'] }, 'remove', ['a/1']).list) === '["b/3"]')
  check('« Select all » on every model lets the shown ones back in', JSON.stringify(kbSelAutoNext({ ...st, exclus: ['a/2', 'z/1'] }, 'add', ['a/2']).exclude) === '["z/1"]')
  check('« Deselect all » that would empty the list is refused', kbSelAutoNext(st, 'remove', ['a/1', 'a/2', 'b/3']).error === 'empty')
  check('more than the host keeps is refused', kbSelAutoNext({ ...custom, max: 2 }, 'add', ['x/1', 'x/2']).error === 'max')
  check('no Auto plugin: nothing is written', kbSelAutoNext(null, 'toggle', 'a/1').error === 'none')
  check('the input list is never changed', JSON.stringify(st.whitelist) === '["a/1","a/2","b/3"]' && JSON.stringify(custom.explicite) === '["a/1"]')

  const seatSrc = source.slice(source.indexOf('const KbModelSeat = (props)'), source.indexOf("'kybers: the composer’s model seat (Kybernos first)'"))
  check('the « A » stands in front of each model, only where Auto picks, and the whole row gives or takes it', /auView \? autoBadge\(given, off !== ''\) : null, logo\(row\.brand\)/.test(seatSrc) && /else if \(whyNotAuto\(row\) === ''\) \{ setErr\(''\); changeAutoList\('toggle', kbSelAutoCle\(row\)\) \}/.test(seatSrc) && /role: auView \? 'menuitemcheckbox' : 'menuitemradio'/.test(seatSrc))
  check('Confirm writes the list kybernos-auto routes among (no second store); a badge alone writes nothing', /postAuto\('\/kybernos-auto\/settings', seatDraft\.scope === 'custom' \? \{ autoWhitelist: seatDraft\.explicite, autoScope: 'custom' \} : \{ autoExclude: seatDraft\.exclus \}\)/.test(seatSrc) && (seatSrc.match(/postAuto\('/g) || []).length === 3 && !/localStorage\.setItem\([^)]*auto/i.test(seatSrc))
  check('the picker reads /kybernos-auto/seat', /fetch\('\/kybernos-auto\/seat'/.test(seatSrc))
  check('the chips filter the list, always, and never write a setting (owner, 2026-12-23: « the filters do nothing »)', /onClick: \(\) => toggleChip\(k\)/.test(seatSrc) && /const toggleChip = \(k\) => setChips\(/.test(seatSrc))
  check('the line above the list: count, A only, Select all, Deselect all', ['model-seat-auto-count', 'model-seat-a-only', 'model-seat-select-all', 'model-seat-deselect-all'].every((k) => seatSrc.includes(k)) && seatSrc.includes("'{n} of {m}'") && seatSrc.includes("'Auto can use'"))
  check('« A only » and the chips narrow the rows shown (worker rows go when a chip is on)', /const rows = hasAuto \? choices\.rows\.filter\(row => passes\(row, chips\)\) : choices\.rows/.test(seatSrc) && /\(!row\.worker && kbSelPassChips/.test(seatSrc) && /\(!onlyA \|\| inAuto\(row\)\)/.test(seatSrc))
  check('the badge is orange when Auto Mode may use the model, grey otherwise', /\.kbmsl-v5 \.abadge\.on\{background:var\(--orange\)/.test(seatCss) && /\.kbmsl-v5 \.abadge\{[^}]*color:var\(--muted\)/.test(seatCss))
}

console.log('The Auto Mode settings in the picker (lot 3, 2026-12-18)')
{
  const { kbSelAutoPool, kbSelSeatState } = rules
  const st = kbSelSeatState({ ok: true, scope: 'custom', explicite: ['a/1', 'b/3', 'z/9'], whitelist: ['a/1', 'b/3', 'z/9', 'a/1'], max: 200, contraintes: { free: true }, models: [{ cle: 'a/1', free: true }, { cle: 'b/3', free: false }, { cle: 'c/4', free: true }] })
  check('the pane counts the « A » models the routing can reach and that meet its constraints', kbSelAutoPool(st) === 1)
  check('no constraint: every « A » model the routing knows, once each', kbSelAutoPool({ ...st, contraintes: {} }) === 2)
  check('no Auto plugin: no count', kbSelAutoPool(null) === null && kbSelAutoPool({ whitelist: [] }) === null)
  const seatSrc = source.slice(source.indexOf('const KbModelSeat = (props)'), source.indexOf("'kybers: the composer’s model seat (Kybernos first)'"))
  check('the pane is kybernos-auto\'s own (routing settings, triangle, decision model), drawn with the picker\'s own pieces', /const AutoPane = typeof window !== 'undefined' && typeof window\.__KB_AUTO_PANE__ === 'function'/.test(seatSrc) && /h\(AutoPane, \{ key: view \+ role, view, rules: seat\.contraintes, saved: autoSeat\.contraintes, start: autoSeat\.reglages, patch, full: full && role === 'kaby', sessionId, onChange: changePatch, kit: \{ line, tip, sign, icon \}, use: canUse \}\)/.test(seatSrc))
}

console.log('Who picks, Confirm, leaving, Usage (2026-12-23)')
{
  const { kbSelSeatState, kbSelAutoNext, kbSelAutoDraft, kbSelSameList, kbSelAutoPool, kbSelWindowName, kbSelIn, kbSelUsage, kbSelUsageOf, kbSelLowest } = rules
  const st = kbSelSeatState({ ok: true, scope: 'all', explicite: [], whitelist: ['a/1', 'a/2'], max: 200, contraintes: {}, models: [{ cle: 'a/1' }, { cle: 'a/2' }] })
  const out = kbSelAutoDraft(st, kbSelAutoNext(st, 'toggle', 'a/1', true))
  check('a badge switched off is a draft: out of the list drawn, the saved seat untouched', out.whitelist.join() === 'a/2' && out.exclus.join() === 'a/1' && st.whitelist.length === 2)
  const back = kbSelAutoDraft(out, kbSelAutoNext(out, 'toggle', 'a/1', true))
  check('...switched on again, nothing differs from what is saved', kbSelSameList(back.whitelist, st.whitelist) && kbSelSameList(back.exclus, st.exclus))
  const none = kbSelAutoDraft(st, kbSelAutoNext(st, 'remove', ['a/1', 'a/2'], true))
  check('« Deselect all » may empty the draft: no model left, which Confirm refuses', kbSelAutoPool(none) === 0)
  check('a typed list is drafted as a typed list', kbSelAutoDraft({ ...st, scope: 'custom', explicite: ['a/1'] }, { list: ['a/1', 'b/3'] }).whitelist.join() === 'a/1,b/3')
  const now = Date.parse('2026-12-23T12:00:00Z')
  check('windows by their length', ['300', '1440', '10080', '43200', '20160'].map((m) => kbSelWindowName(Number(m), 'en')).join() === '5 h,24 h,Weekly,Monthly,14 days')
  check('time left before a reset; past or unknown, nothing', kbSelIn(now + 190 * 60000, now, 'en') === '3h 10m' && kbSelIn(now + 67 * 3600000, now, 'en') === '2d 19h' && kbSelIn(now - 1, now, 'en') === '' && kbSelIn(null, now, 'en') === '')
  const usage = kbSelUsage({ ok: true, usage: [{ window_seconds: 18000, used_percent: 40 }, { window_seconds: 86400, used_percent: 120, exhausted: true, resets_at: '2026-12-23T13:00:00Z' }, { empty: true }] }, 'Solo Plus',
    { providers: [{ id: 'chatgpt', connected: true, plan: 'plus', windows: [{ minutes: 300, leftPct: 9, resetAt: null }] }, { id: 'claude', connected: false, windows: [] }, null] }, now)
  check('usage: the connected plans only, with what is left', usage.map((u) => u.id).join() === 'kybernos,chatgpt' && usage[0].windows[0].leftPct === 60 && usage[0].windows[1].leftPct === 0 && usage[1].windows[0].leftPct === 9, usage)
  check('the lowest window is the one the button names', kbSelLowest(usage, '').id === 'kybernos' && kbSelLowest(usage, 'chatgpt').leftPct === 9 && kbSelLowest([], '') === null)
  const lifted = kbSelUsage({ ok: true, usage: [{ window_seconds: 18000, used_percent: 0, exhausted: false }, { window_seconds: 604800, used_percent: 100, exhausted: false, lifted: true, resets_at: '2026-12-28T03:40:27Z' }] }, 'Solo Plus', null, now)
  check('a limit an added budget lifts is no alarm', lifted[0].windows[1].lifted === true && lifted[0].windows[0].lifted === undefined && kbSelLowest(lifted, '').leftPct === 100, lifted)
  check('nothing readable: no row, never a throw', kbSelUsage(null, '', null, now).length === 0 && kbSelUsage({ ok: false }, '', { providers: 'x' }, now).length === 0)
  check('the plan a model draws on', kbSelUsageOf({ owner: 'openai-codex' }) === 'chatgpt' && kbSelUsageOf({ owner: 'claude-local' }) === 'claude' && kbSelUsageOf({ owner: 'mistral' }) === '' && kbSelUsageOf(null) === '')

  const seatSrc = source.slice(source.indexOf('const KbModelSeat = (props)'), source.indexOf("'kybers: the composer’s model seat (Kybernos first)'"))
  const run = (over) => {
    const events = []
    const body = seatSrc.slice(seatSrc.indexOf('const applyRest = async'), seatSrc.indexOf('const browse ='))
    const v = { full: false, auto: false, tasksAuto: false, tasksSaved: false, usesAuto: true, placeDirty: false, place: null, run: null, makeDirty: [], makeRule: () => null, kbSelPlaceWrite: rules.kbSelPlaceWrite, patch: {}, hasAuto: true, autoSeat: { taches: 'same' }, settingsDirty: false, seatDirty: false, seatDraft: null, sessionId: 's', cannot: false, consent: null, p: {}, modelDirty: false, dirty: true, selected: {}, level: null, afterRef: {}, ...over }
    v.postAuto = async (url, b) => { events.push([url.replace('/kybernos-auto/', ''), b]); return over.fail !== true }
    v.finish = () => events.push(['finish']); v.setErr = (t) => t && events.push(['err']); v.applyRow = () => events.push(['model'])
    for (const k of ['setBusy', 'setAsk', 'setAuto']) v[k] = () => {}
    v.say = (t) => t[1]; v.document = { dispatchEvent () {} }; v.CustomEvent = class {}
    const api = new Function(...Object.keys(v), body + '\nreturn { applyRest, applyAll }')(...Object.values(v))
    return { events, api, v }
  }
  const all = run({ full: true, patch: { routingEuOnly: true }, settingsDirty: true }); await all.api.applyRest()
  check('Confirm « Auto »: the settings, then Auto Mode on for the chat, then closed', JSON.stringify(all.events) === '[["routing/settings",{"routingEuOnly":true}],["session",{"sessionId":"s","on":null}],["finish"]]', all.events)
  const tasks = run({ tasksAuto: true, auto: true }); await tasks.api.applyRest()
  check('Confirm « Me » for Kaby and « Auto » for the subtasks: tasks on Auto, the chat off', JSON.stringify(tasks.events) === '[["routing/settings",{"routingTasks":"auto"}],["session",{"sessionId":"s","on":false}],["finish"]]', tasks.events)
  const same = run({ autoSeat: { taches: 'auto' }, tasksSaved: true, usesAuto: false, patch: { routingEuOnly: true } }); await same.api.applyRest()
  check('Confirm « Same as Kaby »: the tasks follow the chat, and Auto Mode\'s settings are left alone', JSON.stringify(same.events) === '[["routing/settings",{"routingTasks":"same"}],["finish"]]', same.events)
  const bad = run({ tasksAuto: true, fail: true }); await bad.api.applyRest()
  check('a refused write keeps the picker open and says so', bad.events.at(-1)[0] === 'err' && !bad.events.some((e) => e[0] === 'finish'))
  const kinds = run({ usesAuto: true, makeDirty: ['image', 'video', 'audio'], makeRule: (k) => ({ image: { mode: 'auto', models: ['kybernos/flux'], one: 'kybernos/x' }, video: { mode: 'one', models: [], one: 'kybernos-gpu/wan' }, audio: { mode: 'ask', models: [], one: '' } })[k] }); await kinds.api.applyRest()
  check('Confirm the creations: each kind that changed, with what its mode uses', JSON.stringify(kinds.events[0]) === '["routing/settings",{"routingCreations":{"image":{"mode":"auto","models":["kybernos/flux"]},"video":{"mode":"one","one":"kybernos-gpu/wan"},"audio":{"mode":"ask"}}}]', kinds.events)
  const placed = []
  const lend = (answer) => ({ machines: [{ id: 'c1', name: 'Home' }], save: async (next) => { placed.push(next); return answer } })
  const moved = run({ usesAuto: false, placeDirty: true, place: { kaby: 'mac', tasks: 'c1' }, run: lend('') }); await moved.api.applyRest()
  check('Confirm holds for the computer too', JSON.stringify(placed) === '[{"id":"c1","name":"Home","mode":"hybrid"}]' && JSON.stringify(moved.events) === '[["finish"]]', moved.events)
  const held = run({ tasksAuto: true, placeDirty: true, place: { kaby: 'c1', tasks: 'c1' }, run: lend('no') }); await held.api.applyRest()
  check('a computer that is refused: nothing else is written, and the panel says it', placed[1].mode === 'cloud' && JSON.stringify(held.events) === '[["err"]]', held.events)
  const model = run({ modelDirty: true }); model.api.applyAll()
  check('a new model goes first, the rest follows its answer', model.events.length === 1 && model.events[0][0] === 'model' && typeof model.v.afterRef.current === 'function')
  const blocked = run({ cannot: true, modelDirty: true }); blocked.api.applyAll()
  check('Auto Mode with no model cannot be confirmed', blocked.events.length === 0)
  const leaving = (dirty) => { const e = []; new Function('busy', 'dirty', 'setPopup', 'setUsageOpen', 'setPlaceOpen', 'setAsk', 'finish', seatSrc.slice(seatSrc.indexOf('const leave ='), seatSrc.indexOf('closeRef.current = leave')) + '\nleave()')(false, dirty, () => {}, () => {}, () => {}, () => e.push('ask'), () => e.push('close')); return e.join() }
  check('leaving with nothing changed closes; with something not confirmed, it asks first', leaving(false) === 'close' && leaving(true) === 'ask')
  check('every way out goes through that question', /const close = leave/.test(seatSrc) && /onClick: \(\) => \{ if \(open === true\) closeRef\.current\(\)/.test(seatSrc) && /closeRef\.current\(\)\s*\n\s*\}\s*\n\s*const move/.test(seatSrc))
  check('C16-PLUG-2: the consent checkbox takes the focus when the screen opens, and leaving the consent returns it to the search', /if \(!open \|\| consent === null\) return undefined/.test(seatSrc) && seatSrc.includes('model-seat-consent-ack') && /const dismissConsent = \(\) => \{[^}]*searchRef\.current\?\.focus/.test(seatSrc) && seatSrc.includes('onClick: dismissConsent'))
}

console.log('One panel: creations, computers, « Advanced mode » (2026-12-24)')
{
  const { kbSelSeatState, kbSelCreations, kbSelMakeRule, kbSelMakePool, kbSelMakeDirty, kbSelMakeFits, kbSelPlaceOf, kbSelPlaceNext, kbSelPlaceWrite } = rules
  const st = kbSelSeatState({ ok: true, whitelist: [], creations: { image: { mode: 'auto', models: ['kybernos/a', 3] }, video: { mode: 'one', one: 'kybernos/v' }, audio: { mode: 'x' } } })
  check('the rule of each kind is read, a wrong one asks first', JSON.stringify(st.creations) === '{"image":{"mode":"auto","models":["kybernos/a"],"one":""},"video":{"mode":"one","models":null,"one":"kybernos/v"},"audio":{"mode":"ask","models":null,"one":""}}', st.creations)
  check('an older host sends none: no card of creations', kbSelSeatState({ ok: true, whitelist: [] }).creations === null)
  const c = kbSelCreations({ ok: true, connected: true, best: { image: ['kybernos/a', 'kybernos-gpu/q'] }, image: [{ key: 'kybernos/a', name: 'A', zdr: true }, { key: 'kybernos-gpu/q', name: 'Q', gpu: true }, { key: 'kybernos-gpu/q@1', name: 'Q', gpu: true, where: 'Lab', off: 'gpu_paused' }, null], video: 'x' })
  check('every model with its kind and who runs it', c.rows.map((x) => x.kind + ' ' + x.by).join() === 'image Kybernos Cloud,image Kybernos GPU,image Lab' && c.best.video.length === 0 && kbSelCreations({ ok: false }) === null, c)
  const saved = { mode: 'ask', models: null, one: '' }
  const auto = kbSelMakeRule(saved, { mode: 'auto' }, c.best.image)
  check('Auto starts with the « A » on the two best', auto.models.join() === 'kybernos/a,kybernos-gpu/q' && kbSelMakePool(c.rows, 'image', auto, {}).length === 2)
  check('a model that cannot be used is never picked, whatever its « A »', kbSelMakePool(c.rows, 'image', { ...auto, models: ['kybernos-gpu/q@1'] }, {}).length === 0)
  check('the rules of Auto Mode hold: a GPU is one of the person\'s machines', kbSelMakePool(c.rows, 'image', auto, { local: true }).map((x) => x.key).join() === 'kybernos-gpu/q' && kbSelMakeFits(c.rows[0], { zdr: true }) && !kbSelMakeFits(c.rows[0], { europe: true }) && !kbSelMakeFits(c.rows[1], { free: true }))
  check('only what the mode uses counts as a change', kbSelMakeDirty(saved, auto, c.best.image) && !kbSelMakeDirty({ ...saved, mode: 'auto' }, auto, c.best.image) && !kbSelMakeDirty(saved, { ...saved, models: ['x'] }, []) && kbSelMakeDirty({ mode: 'one', one: 'a', models: null }, { mode: 'one', one: 'b', models: [] }, []))
  const local = kbSelPlaceOf({ mode: 'local', target: null }), hybrid = kbSelPlaceOf({ mode: 'hybrid', target: { id: 'c1' } }), cloud = kbSelPlaceOf({ mode: 'cloud', target: { id: 'c1' } })
  check('the three modes of the chat, as two places', JSON.stringify([local, hybrid, cloud, kbSelPlaceOf(null)]) === '[{"kaby":"mac","tasks":"mac"},{"kaby":"mac","tasks":"c1"},{"kaby":"c1","tasks":"c1"},{"kaby":"mac","tasks":"mac"}]')
  check('Kaby on a computer takes the subtasks along, and gives them back on this Mac', JSON.stringify([kbSelPlaceNext(local, local, 'kaby', 'c2'), kbSelPlaceNext(cloud, hybrid, 'kaby', 'mac'), kbSelPlaceNext(cloud, cloud, 'kaby', 'mac')]) === '[{"kaby":"c2","tasks":"c2"},{"kaby":"mac","tasks":"c1"},{"kaby":"mac","tasks":"mac"}]')
  check('subtasks move alone while Kaby is on this Mac, never when it is elsewhere', kbSelPlaceNext(local, local, 'tasks', 'c1').kaby === 'mac' && kbSelPlaceNext(cloud, cloud, 'tasks', 'mac') === cloud && kbSelPlaceNext(hybrid, hybrid, 'kaby', 'mac') === hybrid)
  check('written as the host keeps it', JSON.stringify([local, hybrid, cloud].map((x) => kbSelPlaceWrite(x, [{ id: 'c1', name: 'Home' }]))) === '[{"id":null,"name":"","mode":"local"},{"id":"c1","name":"Home","mode":"hybrid"},{"id":"c1","name":"Home","mode":"cloud"}]')
  const seatSrc = source.slice(source.indexOf('const KbModelSeat = (props)'), source.indexOf("'kybers: the composer’s model seat (Kybernos first)'"))
  check('without « Advanced mode » the panel shows Kaby only, and says in one line what else is set', /const role = adv \? roleSel : 'kaby'/.test(seatSrc) && seatSrc.includes("'Set in Advanced: '") && seatSrc.includes("'Back to basic'") && /adv \|\| beyond\.length === 0 \? null/.test(seatSrc))
  check('the panel takes the place of the computer\'s button, and gives it back', /window\.__KB_SEAT_PLACE__ = true/.test(seatSrc) && /delete window\.__KB_SEAT_PLACE__/.test(seatSrc) && seatSrc.includes("'kbmsl:open-place'"))
}

console.log('two ways to one model: API or CLI (« Runs through », 2026-12-23)')
{
  const helpers = source.slice(start, source.indexOf('const KbModelSeat = ', end))
  const { kbSelChoices, kbSelTwins, kbSelMergeWays, kbSelReadWays, kbSelAutoCle } = new Function(helpers + '\nreturn { kbSelChoices, kbSelTwins, kbSelMergeWays, kbSelReadWays, kbSelAutoCle }')()
  const G = group('google', 'Google', [model('gemini-3-flash', 'Gemini 3 Flash'), model('gemini-3-pro', 'Gemini 3 Pro')])
  const GC = group('gemini-local', 'Gemini CLI', [model('gemini-3-flash', 'gemini-3-flash'), model('gemini-only', 'CLI only'), model('gemini-3-pro-customtools', 'gemini-3-pro')])
  const O = group('opencode', 'OpenCode Zen', [model('big-pickle', 'Big Pickle')])
  const OC = group('opencode-local', 'OpenCode CLI', [model('opencode/big-pickle', 'Big Pickle')])
  const groups = [G, GC, O, OC, DEEPSEEK]
  const twins = kbSelTwins(groups)
  check('twins: same model by the key and by the CLI, whatever prefix the CLI writes', [...twins.keys()].join() === 'google/gemini-3-flash,google/gemini-3-pro,opencode/big-pickle', [...twins.keys()].join())
  check('one way only: no twin', kbSelTwins([G, DEEPSEEK]).size === 0 && kbSelTwins([GC]).size === 0)
  check('a hidden model is no twin', kbSelTwins([G, group('gemini-local', 'x', [model('gemini-3-flash', 'x', { visible: false })])]).size === 0)
  const rowsOf = (prefs = {}, keys = [], fav = () => false, scope = 'kybernos', brand = '') => kbSelMergeWays(kbSelChoices(groups, [], {}, fav, scope, brand, '', 'en').rows, twins, prefs, keys, fav)
  const flash = (rows) => rows.filter((r) => r.wayId === 'google/gemini-3-flash')
  const cliKey = JSON.stringify(['llm', 'gemini-local', 'gemini-3-flash'])
  const plain = rowsOf()
  check('the model is listed once, and nothing else is lost', flash(plain).length === 1 && plain.length === 6, plain.map((r) => r.key).join(' '))
  check('the API is the default way', flash(plain)[0].way === 'api' && flash(plain)[0].owner === 'google')
  check('the way chosen last is remembered', flash(rowsOf({ 'google/gemini-3-flash': 'cli' }))[0].key === cliKey)
  check('what the chat uses, or the draft, wins over it', flash(rowsOf({}, [undefined, cliKey]))[0].way === 'cli' && flash(rowsOf({ 'google/gemini-3-flash': 'cli' }, [JSON.stringify(['llm', 'google', 'gemini-3-flash']), cliKey]))[0].way === 'api')
  check('both ways are on the row, under one name', flash(plain)[0].ways.cli === cliKey && flash(rowsOf({}, [cliKey]))[0].name === 'Gemini 3 Flash')
  const cliFav = (kind, owner) => owner === 'gemini-local'
  check('a filter or the favorites keep one way: that one is shown', flash(rowsOf({}, [], undefined, 'kybernos', 'Gemini CLI'))[0]?.way === 'cli' && flash(rowsOf({ 'google/gemini-3-flash': 'cli' }, [], undefined, 'kybernos', 'Google'))[0]?.way === 'api' && flash(rowsOf({}, [], cliFav, 'fav'))[0]?.way === 'cli')
  check('Auto Mode only ever sees the API way', kbSelAutoCle(flash(rowsOf({}, [cliKey]))[0]) === 'google/gemini-3-flash')
  check('a model only the CLI has keeps its own row', plain.some((r) => r.owner === 'gemini-local' && r.model.id === 'gemini-only' && r.ways === undefined))
  check('no twin: the rows are the very same', (() => { const r = kbSelChoices([DEEPSEEK], [], {}, () => false, 'kybernos', '', '', 'en').rows; return kbSelMergeWays(r, kbSelTwins([DEEPSEEK]), {}, [], () => false) === r })())
  check('a damaged memory is an empty one', JSON.stringify(kbSelReadWays({ getItem: () => '{' })) === '{}' && JSON.stringify(kbSelReadWays({ getItem: () => '[1]' })) === '{}' && JSON.stringify(kbSelReadWays(null)) === '{}')
}

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
