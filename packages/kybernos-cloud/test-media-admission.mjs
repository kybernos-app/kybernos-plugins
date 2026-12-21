// Media admission, end to end and offline: the model list of `create_image` / `create_video` must tell plan entitlement
// (`available`), one provider's missing acceptance and an old catalogue apart; a mixed model may work through its eligible provider;
// a named model is never swapped for another when refused; selection keeps the server's 1000-model page. No server, no network, no real bytes.
import assert from 'node:assert/strict'
import { MAX_MODELS, chooseModel, imageTool, pictureModels, sayRefusal as imageError } from './kyby-image.mjs'
import { videoModels, sayRefusal as videoError, videoTool } from './kyby-video.mjs'

let checks = 0
const ok = (condition, message) => { assert.ok(condition, message); checks += 1 }
const fail = (condition, message) => { assert.ok(!condition, message); checks += 1 }

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('rest-of-a-png')])
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.from('rest-of-an-mp4')])
const b64 = (b) => b.toString('base64')

const makeModel = (kind, id, extra = {}) => ({
  id,
  kind,
  display_name: id,
  unit_pricing: { unit: kind === 'image' ? 'image' : 'second', usd: kind === 'image' ? '0.02' : '0.10' },
  available: true,
  ...extra
})

/** A scripted world for one tool: catalogue, answer, disk, optional AI Routing ranking. */
const world = (kind, options = {}) => {
  const disk = new Map()
  const calls = { generate: [], models: 0 }
  const deps = {
    models: async () => { calls.models += 1; return typeof options.catalogue === 'function' ? options.catalogue() : options.catalogue },
    generate: async (body) => {
      calls.generate.push(body)
      if (options.answer !== undefined) return options.answer
      return kind === 'image'
        ? { status: 200, body: { data: [{ b64_json: b64(PNG) }] } }
        : { status: 200, body: { seconds: body.duration, data: [{ b64_json: b64(MP4) }] } }
    },
    workingFolder: async () => '/work/chat-1',
    io: { mkdir: () => {}, writeFile: (file, bytes) => disk.set(file, bytes) },
    now: () => new Date('2026-12-20T15:00:00.000Z')
  }
  if (kind === 'video') deps.download = async () => null
  if (options.recommend !== undefined) deps.recommend = options.recommend
  return { tool: kind === 'image' ? imageTool(deps) : videoTool(deps), disk, calls }
}

const kinds = [
  { kind: 'image', parse: pictureModels, describe: imageError, line: (m) => m.id, word: 'picture' },
  { kind: 'video', parse: videoModels, describe: videoError, line: (m) => m.id, word: 'video' }
]

for (const { kind, parse, describe, line } of kinds) {
  // ── the catalogue parser and the chooser ──────────────────────────────────
  const pending = { id: 'retained', acceptance: 'required' }
  const catalogue = (providers) => parse({ data: [{ id: 'fixture', kind, provider: { acceptance: 'required', providers } }] })
  for (const acceptance of ['accepted', 'not_required']) {
    const models = catalogue([pending, { id: 'standard', acceptance }])
    for (const asked of ['', 'fixture']) ok(chooseModel(models, asked, kind, line).model === 'fixture', kind + ': a mixed model is usable through its eligible provider (' + acceptance + ')')
  }
  // No explicit evidence of an eligible provider: the old catalogue's summary blocks it (conservative fallback).
  for (const providers of [undefined, [], [pending], [pending, null], [pending, { id: 'other', acceptance: 'unknown' }], [pending, { ...pending, acceptance: 'accepted' }]]) {
    for (const asked of ['', 'fixture']) ok(/accept/i.test(chooseModel(catalogue(providers), asked, kind, line).error || ''), kind + ': no eligible provider stays blocked')
  }
  // Refusal sentences name the server code (or say not accepted for provider_not_accepted).
  for (const [status, code] of [[402, 'budget_not_configured'], [402, 'payment_past_due'], [402, 'extra_cap_exhausted'], [402, 'computer_budget_exhausted'], [403, 'model_not_in_plan'], [403, 'provider_not_allowed'], [404, 'workspace_not_found'], [429, 'budget_held'], [429, 'computer_budget_held'], [503, 'model_unavailable']]) {
    ok(describe({ status, body: { error: { code } } }).includes(code), kind + ': ' + code + ' is told by its code')
  }
  ok(/not accepted/.test(describe({ status: 403, body: { error: { code: 'provider_not_accepted' } } })), kind + ': provider_not_accepted says the workspace has not accepted the provider')

  // A model outside the plan followed by the same model included: the catalogue is read per call.
  {
    const outside = makeModel(kind, 'premium', { available: false })
    const included = makeModel(kind, 'standard')
    const plan = { data: [outside, included] }
    const w = world(kind, { catalogue: () => ({ status: 200, body: { data: plan.data } }) })
    let r = await w.tool.execute({ prompt: 'one loaf', name: 'first' }, {})
    ok(r.ok && w.calls.generate.length === 1 && w.calls.generate[0].model === 'standard', kind + ': the model outside the plan is skipped by the default')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'premium', name: 'off' }, {})
    ok(!r.ok && /model_not_in_plan/.test(r.text) && w.calls.generate.length === 1 && w.disk.size === 1, kind + ': a named model outside the plan is refused before any call and writes no file')
    plan.data = [{ ...outside, available: true }, included]
    r = await w.tool.execute({ prompt: 'one loaf', name: 'second' }, {})
    ok(r.ok && w.calls.generate.length === 2 && w.calls.generate[1].model === 'premium', kind + ': once the plan includes it, the same model becomes the default')
    const plans = parse({ data: [outside, included] })
    ok(chooseModel(plans, '', kind, line).model === 'standard' && chooseModel(plans, 'premium', kind, line).error.includes('model_not_in_plan'), kind + ': chooser agrees on plan entitlement')
    const allOutside = world(kind, { catalogue: { status: 200, body: { data: [makeModel(kind, 'only-premium', { available: false })] } } })
    r = await allOutside.tool.execute({ prompt: 'one loaf' }, {})
    ok(!r.ok && /No eligible/.test(r.text) && /outside the workspace plan/.test(r.text) && !/accept/i.test(r.text) && allOutside.calls.generate.length === 0, kind + ': only outside-plan models is told as such, not as an acceptance')
  }

  // Mixed providers: one pending, one accepted/not_required is usable; every provider pending is refused.
  {
    const mixed = makeModel(kind, 'mixed', { provider: { acceptance: 'required', providers: [{ id: 'pending-provider', name: null, acceptance: 'required' }, { id: 'ready-provider', name: null, acceptance: 'accepted' }] } })
    const stopped = makeModel(kind, 'stopped', { provider: { acceptance: 'required', providers: [{ id: 'pending-provider', name: null, acceptance: 'required' }] } })
    const free = makeModel(kind, 'free', { provider: { acceptance: 'not_required', providers: [{ id: 'other-provider', name: null, acceptance: 'not_required' }] } })
    const w = world(kind, { catalogue: { status: 200, body: { data: [stopped, mixed, free] } } })
    let r = await w.tool.execute({ prompt: 'one loaf', name: 'mixed-default' }, {})
    ok(r.ok && w.calls.generate.length === 1 && w.calls.generate[0].model === 'mixed', kind + ': a mixed model is the default when its accepted provider can serve it')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'mixed', name: 'mixed-named' }, {})
    ok(r.ok && w.calls.generate.length === 2 && w.calls.generate[1].model === 'mixed', kind + ': a mixed model works when named')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'stopped', name: 'stopped' }, {})
    ok(!r.ok && w.calls.generate.length === 2 && /Usable now: mixed.*; free/.test(r.text) && /AI Providers and Models/.test(r.text), kind + ': every provider pending is refused before any call and lists the usable models')
    ok(w.disk.size === 2, kind + ': the refused named model left no file')
    // An old catalogue (no per-provider evidence) keeps the block.
    const old = world(kind, { catalogue: { status: 200, body: { data: [makeModel(kind, 'old', { provider: { acceptance: 'required' } })] } } })
    r = await old.tool.execute({ prompt: 'one loaf' }, {})
    ok(!r.ok && /accept/i.test(r.text) && old.calls.generate.length === 0, kind + ': an old catalogue without providers stays blocked by the summary')
  }

  // Refusals from the server at call time leave no file and do not look for another model.
  for (const [status, code, say] of [
    [403, 'model_not_in_plan', /not included in the workspace plan/],
    [403, 'provider_not_accepted', /not accepted the provider/],
    [403, 'provider_not_allowed', /excludes this model/],
    [402, 'budget_not_configured', /budget is not configured/],
    [402, 'payment_past_due', /Payment is overdue/],
    [402, 'extra_cap_exhausted', /extra spending limit/],
    [402, 'computer_budget_exhausted', /monthly model budget/],
    [404, 'workspace_not_found', /selected workspace is unavailable/],
    [429, 'budget_held', /reserved the remaining budget/],
    [503, 'model_unavailable', /No deployment is available/]
  ]) {
    const w = world(kind, { catalogue: { status: 200, body: { data: [makeModel(kind, 'fixture')] } }, answer: { status, body: { error: { code, message: 'x' } } } })
    const r = await w.tool.execute({ prompt: 'one loaf' }, {})
    ok(!r.ok && w.calls.generate.length === 1 && w.disk.size === 0 && say.test(r.text) && (code === 'provider_not_accepted' || r.text.includes(code)), kind + ': ' + code + ' refusal is one sentence, no file, no second call')
    if (kind === 'video') fail(/picture/i.test(r.text), 'video: ' + code + ' refusal never says picture')
  }

  // Selection keeps the server's 1000-model page; the 1001st is refused by name, no bypass through an explicit choice.
  {
    const many = Array.from({ length: MAX_MODELS + 1 }, (_, i) => makeModel(kind, 'm' + i))
    ok(MAX_MODELS === 1000 && parse({ data: many }).length === 1000, kind + ': the catalogue read keeps up to the server page of 1000 models of the kind')
    const padded = Array.from({ length: 25 }, (_, i) => ({ id: 'chat-' + i, kind: 'chat' })).concat(many)
    ok(parse({ data: padded }).length === 1000 && parse({ data: padded })[0].id === 'm0', kind + ': other kinds do not eat the 1000 models')
    const w = world(kind, { catalogue: { status: 200, body: { data: many } } })
    let r = await w.tool.execute({ prompt: 'one loaf', model: 'm999', name: 'in-cap' }, {})
    ok(r.ok && w.calls.generate.length === 1 && w.calls.generate[0].model === 'm999', kind + ': the 1000th model can be named')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'm1000', name: 'past-cap' }, {})
    ok(!r.ok && /not a (picture|video) model/.test(r.text) && w.calls.generate.length === 1 && w.disk.size === 1, kind + ': the 1001st model is refused before any call, even named')
    // 100 excluded models in front do not hide the 101st eligible one (the old 100 cap dropped it).
    const excluded = Array.from({ length: 100 }, (_, i) => makeModel(kind, 'excluded-' + i, { available: false }))
    const eligible = makeModel(kind, 'eligible')
    const front = [...excluded, eligible]
    ok(parse({ data: front }).length === 101 && parse({ data: front }).filter((m) => !m.blocked).map((m) => m.id).join() === 'eligible', kind + ': 100 models outside the plan do not hide the 101st eligible model')
    const wFront = world(kind, { catalogue: { status: 200, body: { data: front } } })
    r = await wFront.tool.execute({ prompt: 'one loaf', name: 'front' }, {})
    ok(r.ok && wFront.calls.generate.length === 1 && wFront.calls.generate[0].model === 'eligible', kind + ': the default reaches the 101st eligible model behind 100 excluded ones')
  }

  // An explicit choice is used as asked; a blocked or outside-plan model is never silently swapped.
  {
    const outside = makeModel(kind, 'premium', { available: false })
    const stopped = makeModel(kind, 'stopped', { provider: { acceptance: 'required', providers: [{ id: 'pending-provider', name: null, acceptance: 'required' }] } })
    const mixed = makeModel(kind, 'mixed', { provider: { acceptance: 'required', providers: [{ id: 'pending-provider', name: null, acceptance: 'required' }, { id: 'ready-provider', name: null, acceptance: 'accepted' }] } })
    const included = makeModel(kind, 'included')
    const w = world(kind, { catalogue: { status: 200, body: { data: [outside, stopped, mixed, included] } }, recommend: async () => ['premium', 'stopped', 'mixed'] })
    let r = await w.tool.execute({ prompt: 'one loaf' }, {})
    ok(!r.ok && /1\. mixed/.test(r.text) && /2\. included/.test(r.text) && !/premium/.test(r.text) && !/stopped/.test(r.text) && w.calls.generate.length === 0, kind + ': AI Routing ranking skips outside-plan and blocked models, asks the user and generates nothing')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'included', name: 'explicit' }, {})
    ok(r.ok && w.calls.generate.length === 1 && w.calls.generate[0].model === 'included', kind + ': an explicit usable model is called without the ranking prompt')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'premium', name: 'refused' }, {})
    ok(!r.ok && /model_not_in_plan/.test(r.text) && w.calls.generate.length === 1, kind + ': the explicit outside-plan choice is refused, not swapped for another model')
    r = await w.tool.execute({ prompt: 'one loaf', model: 'stopped', name: 'refused2' }, {})
    ok(!r.ok && /wait|not accepted its provider/.test(r.text) && w.calls.generate.length === 1, kind + ': the explicit all-pending choice is refused, not swapped')
    ok(w.disk.size === 1, kind + ': no file came from the refused name choices')
  }
}

console.log(checks + ' media admission checks passed (create_image and create_video, offline)')
