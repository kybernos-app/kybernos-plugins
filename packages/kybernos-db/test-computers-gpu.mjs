import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const SOURCE = readFileSync(new URL('./screens/computers-gpu.js', import.meta.url), 'utf8')
const uid = () => randomUUID()
const enc = encodeURIComponent
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

function makeKit() {
  const listeners = {}
  const dlgEl = { addEventListener(type, fn) { (listeners[type] ||= []).push(fn) } }
  const env = { dialog: null, dialogOpen: false, toasts: [], reloads: 0, redrawCalls: 0, calls: [], onFetch: null, brief: null }
  const ctx = {
    window: {}, LANG: 'en',
    A: { close() { env.dialogOpen = false; for (const fn of (listeners.close || []).splice(0)) fn({ target: dlgEl }) } },
    MK: { recs: {}, put: {}, open: '', filt: {}, pg: {}, busy: 0, dlg: null },
    CSS: { escape: s => String(s) },
    fe: (fr, en) => ctx.LANG === 'fr' ? fr : en,
    h: esc,
    ic: (n, s = 16) => `<svg class="ic" data-ic="${n}" width="${s}" height="${s}"></svg>`,
    btnS: (action, label, cls = 'soft', icon = '') => `<button class="bt ${cls}" data-a="${esc(action)}">${icon ? ctx.ic(icon) : ''}<span>${esc(label)}</span></button>`,
    it: (icon, title, sub = '', end = '', action = '') => `<${action ? `button data-a="${esc(action)}"` : 'div'}>${String(icon).startsWith('<') ? icon : `<i class="mic">${ctx.ic(icon, 17)}</i>`}<span>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${end}</${action ? 'button' : 'div'}>`,
    bdg: (text, color = 'gray') => `<span class="bd ${color}">${esc(text)}</span>`,
    lines: list => `<div class="rl">${list.join('')}</div>`,
    sect: (title, body, more = '') => `<section class="fs own"><h3><span>${esc(title)}</span><span class="sp"></span>${more}</h3>${body}</section>`,
    dlg(title, body, foot = '', cls = '') { env.dialog = { title, body, foot, cls }; env.dialogOpen = true },
    toast(text) { env.toasts.push(String(text)) },
    $: sel => sel === '#dlg' ? dlgEl : null,
    norm,
    long: (key, list, line, none, n = 6, bare = 0) => {
      if (!list.length) return `<p class="hint">${none}</p>`
      const q = norm(ctx.MK.filt[key] || '')
      const filtered = q ? list.filter(x => norm(JSON.stringify(x)).includes(q)) : list
      const pages = Math.max(1, Math.ceil(filtered.length / n)), p = Math.max(0, Math.min(ctx.MK.pg[key] || 0, pages - 1))
      const slice = filtered.slice(p * n, p * n + n)
      const search = !bare && list.length > n ? `<label class="mkq"><input class="in" data-mkq="${esc(key)}" value="${esc(ctx.MK.filt[key] || '')}"></label>` : ''
      const pager = pages < 2 ? '' : `<div class="mkpg"><button class="ib" data-a="${esc('mkpg:' + key + '|' + (p - 1))}"${p ? '' : ' disabled'}></button><button class="ib" data-a="${esc('mkpg:' + key + '|' + (p + 1))}"${p < pages - 1 ? '' : ' disabled'}></button></div>`
      return search + ctx.lines(slice.map(line)) + pager
    },
    document: { addEventListener(type, fn) { (listeners[type] ||= []).push(fn) }, querySelector() { return null }, activeElement: { tagName: 'BODY' } },
    AbortController, AbortSignal, setTimeout, clearTimeout,
    fetch: async (url, init = {}) => {
      const call = { url: String(url), init, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined }
      env.calls.push(call)
      if (env.onFetch) { const custom = await env.onFetch(call); if (custom !== undefined) return custom }
      if (call.url === '/kybernos-cloud/fleet/gpu' && call.method === 'GET') return json(200, env.brief)
      return json(200, { ok: false, error: 'refused' })
    },
  }
  ctx.sec = (title, list, more = '', hint = '') => {
    const body = (Array.isArray(list) ? ctx.lines(list) : list) + (hint ? `<p class="hint">${hint}</p>` : '')
    return ctx.sect(title, body, more)
  }
  runInNewContext(SOURCE, ctx)
  env.ctx = ctx
  env.gpu = ctx.window.ccGpu({ redraw: () => { env.redrawCalls += 1 }, reload: async () => { env.reloads += 1 } })
  env.html = () => env.gpu.html()
  env.dialogHtml = () => { const d = env.dialog; return d ? d.title + d.body + d.foot : '' }
  env.fireInput = target => { for (const fn of listeners.input || []) fn({ target }) }
  env.posts = () => env.calls.filter(c => c.method === 'POST')
  return env
}

function fixture(opts = {}) {
  const people = [['owner', 'owner', 'Owner One'], ['admin', 'admin', 'Admin Two'], ['alice', 'member', 'Alice Martin'], ['bob', 'member', 'Bob Durand'], ['chloe', 'member', 'Chloé Petit'], ['david', 'member', 'David Roux'], ['elodie', 'member', 'Élodie Blanc'], ['farid', 'member', 'Farid Haddad']]
    .map(([key, role, name]) => ({ key, user_id: uid(), role, status: 'active', name, email: key + '@example.test' }))
  const by = Object.fromEntries(people.map(p => [p.key, p]))
  const members = [...people, { key: 'gone', user_id: uid(), role: 'member', status: 'removed', name: 'Gone', email: 'gone@example.test' }]
  const kybId = uid(), ownId = uid()
  const model = (id, extra = {}) => ({ id, name: id, capability: 'llm', vram_gb: 24, uncensored: false, available: true, not_served: false, from_cents_per_hour: 90, provider: 'modal', card: 'l4', context: 8192, start_seconds: 120, ...extra })
  const models = [
    model('meta/Llama-3', { name: 'Llama 3' }),
    model('flux-dev', { name: 'Flux', capability: 'image', from_cents_per_hour: 120 }),
    model('whisper', { name: 'Whisper', capability: 'stt', vram_gb: 8 }),
    model('musicgen', { name: 'MusicGen', capability: 'music' }),
    model('not-ready', { name: 'Not ready', available: false, not_served: true, capability: 'call', from_cents_per_hour: null }),
    model('m-6'), model('m-7'), model('m-8'), model('m-9'), model('m-10'),
  ]
  if (opts.models) models.splice(0, models.length, ...opts.models)
  const instances = opts.instances || [
    { id: kybId, name: 'Team GPU', provider: 'kybernos', state: 'active', shared: false, capacity: 2, members: [by.alice.user_id], models: ['meta/Llama-3'], card: 'l4', idle_seconds: 300, month_cap_cents: 5000, month_spent_cents: 1200, created_at: '2026-12-20T10:00:00.000Z', endpoint: 'https://secret-gateway.example.test', provider_key_hint: 'wxyz' },
    { id: ownId, name: 'Own gateway', provider: 'runpod', state: 'paused', shared: true, capacity: null, members: null, models: ['flux-dev'], card: 'l4', idle_seconds: null, month_cap_cents: null, created_at: '2026-12-21T10:00:00.000Z' },
  ]
  const offer = {
    enabled: true, in_plan: true, can_manage: opts.canManage !== false, paid_with: 'credits',
    from_cents_per_hour: 90, credit_cents: 4000, low_credit: opts.lowCredit === true, stop_balance_cents: 2000, warning_balance_cents: 2500,
    activated: true, min_activation_cents: 4000, min_start_cents: 2000, start_blocked: opts.blocked === true,
    day: { seconds: 60, max_seconds: 3600, alert: false }, task_max_seconds: 600, tail_seconds: 120, multiple_pct: 300,
    month: { seconds: 1800, cents: 450 }, may_use: opts.mayUse !== false, kybernos_allowed: opts.kybernosAllowed !== false,
    allowed_models: opts.allowed_models || [], models, instances, cards: [],
  }
  const policy = {
    personal: opts.personal === true, members: opts.members || 'admins', kybernos: opts.kybernos !== false,
    models: opts.policyModels || ['meta/Llama-3'], max_vram_gb: null, member_day_seconds: null, max_concurrent: null,
    platform_max_concurrent: 3, listed: opts.listed || [{ user_id: by.alice.user_id, day_seconds: 1800 }],
  }
  const live = { at: '2026-12-29T10:00:00.000Z', gpus: [{ target: 'kybernos', running: 1, waiting: 0, my_place: null, awake: true }, { target: kybId, running: 0, waiting: 1, my_place: 1, awake: false }] }
  const history = { jobs: [{ job_id: uid(), model: 'meta/Llama-3', provider: 'modal', created_at: '2026-12-29T09:00:00.000Z', status: 'settled', seconds: 12, settled: true, cost_usd: 0.04, cost_cents: 4 }] }
  const brief = {
    ok: true, workspace_id: uid(), personal: opts.personal === true, role: opts.role || 'admin',
    can_manage: opts.canManage !== false, can_manage_policy: opts.canPolicy !== false,
    members, offer, policy, live, history,
  }
  return { people, by, members, kybId, ownId, offer, policy, models, instances, live, history, brief }
}

function standardPreview(f, body) {
  if (body.policy) {
    const after = { ...f.policy, ...body.policy }
    if (body.policy.listed === undefined) after.listed = f.policy.listed
    return { ok: true, ticket: 'ticket-1', kind: 'policy', workspace_id: f.brief.workspace_id, expiresIn: 60000,
      before: { members: f.policy.members, kybernos: f.policy.kybernos, models: f.policy.models, max_vram_gb: f.policy.max_vram_gb, member_day_seconds: f.policy.member_day_seconds, max_concurrent: f.policy.max_concurrent, listed: f.policy.listed },
      after: { members: after.members, kybernos: after.kybernos, models: after.models, max_vram_gb: after.max_vram_gb, member_day_seconds: after.member_day_seconds, max_concurrent: after.max_concurrent, listed: after.listed } }
  }
  const inst = f.instances.find(i => i.id === body.instance.id)
  const after = { ...inst, ...body.instance }
  return { ok: true, ticket: 'ticket-1', kind: 'instance', workspace_id: f.brief.workspace_id, expiresIn: 60000, name: inst.name,
    before: { ...inst }, after }
}

test('load() stores the GPU brief without redrawing; html() renders usage, available models, instances, rules and own runs with no leaks', async () => {
  const f = fixture({ lowCredit: true, blocked: true })
  const e = makeKit(); e.brief = f.brief
  const before = e.html()
  assert.match(before, /Reading GPU and models/)
  await e.gpu.load()
  assert.equal(e.redrawCalls, 0)
  assert.deepEqual(e.calls.map(c => c.url), ['/kybernos-cloud/fleet/gpu'])
  assert.equal(e.calls[0].init.credentials, 'same-origin')
  assert.equal(e.calls[0].init.cache, 'no-store')
  const html = e.html()
  assert.equal(html.includes('<header'), false, 'the shell owns the header')
  for (const title of ['GPU and credits', 'Available models', 'GPU instances', 'Team GPU rules', 'My latest GPU runs']) assert.ok(html.includes(title), title)
  assert.match(html, /\$40\.00/)
  assert.match(html, /\$4\.50/)
  assert.match(html, /Today \(you\)/)
  assert.match(html, /This month \(workspace\)/)
  assert.match(html, /Low balance/)
  assert.match(html, /Start blocked/)
  assert.match(html, /Llama 3/)
  assert.match(html, /Disponible|Available/)
  assert.match(html, /Not served yet/)
  assert.match(html, /Team GPU/)
  assert.match(html, /Own gateway/)
  assert.match(html, /\$50\.00 a month/)
  assert.match(html, /\$12\.00 \/ \$50\.00 a month/)
  assert.match(html, /data-a="ccGpuInstance:/)
  assert.match(html, /data-a="ccGpuPolicy"/)
  assert.match(html, /Kybernos GPU/)
  assert.match(html, /Who may use/)
  assert.match(html, /Llama 3/)
  assert.match(html, /Settled/)
  assert.match(html, /\$0\.04/)
  const text = html
  for (const p of f.members) { assert.equal(text.includes(p.email), false, 'no e-mail'); assert.equal(text.includes(p.user_id), false, 'no account id') }
  for (const secret of ['secret-gateway', 'wxyz', 'endpoint', 'provider_key_hint']) assert.equal(text.includes(secret), false, secret)
  assert.equal(e.posts().length, 0)

  // Member without management rights sees no Manage/Edit buttons; rules still readable.
  const m = fixture({ canManage: false, canPolicy: false })
  const me = makeKit(); me.brief = m.brief; await me.gpu.load()
  assert.equal(me.html().includes('ccGpuInstance:'), false)
  assert.equal(me.html().includes('ccGpuPolicy'), false)
  // Personal workspace explains that team rules do not apply.
  const pp = fixture({ personal: true, canPolicy: false })
  pp.policy.personal = true
  const pe = makeKit(); pe.brief = pp.brief; await pe.gpu.load()
  assert.match(pe.html(), /Personal workspace: no team rules/)
  assert.equal(pe.html().includes('ccGpuPolicy'), false)
})

test('French copy uses ccGpuT and tu; errors and malformed answers fall back honestly; hostile text is escaped', async () => {
  const f = fixture()
  f.models[0].name = '<img src=x onerror=1>'
  const e = makeKit(); e.ctx.LANG = 'fr'; e.brief = f.brief; await e.gpu.load()
  const html = e.html()
  for (const text of ['GPU et crédits', 'Modèles disponibles', 'Instances GPU', 'Règles GPU de l’équipe', 'Mes dernières exécutions GPU', 'Gérer', 'Modifier', 'Crédits', 'Aujourd’hui (toi)']) assert.ok(html.includes(text), text)
  assert.equal(/\b(vous|votre|vos)\b/i.test(html), false, 'French uses tu')
  assert.equal(html.includes('<img src=x'), false)
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'))
  // Refusals map to closed messages and never reflect arbitrary server text.
  for (const [body, want] of [[{ ok: false, error: 'not_connected' }, /not signed in/], [{ ok: false, error: 'forbidden' }, /cannot manage this GPU/], [{ ok: false, error: 'gpu_not_allowed' }, /rules do not allow/], [{ ok: false, error: '<img src=x>' }, /did not go through/]]) {
    const x = makeKit(); x.onFetch = async () => json(200, body); await x.gpu.load()
    assert.match(x.html(), want)
    assert.equal(x.html().includes('<img src=x'), false)
  }
  const net = makeKit(); net.onFetch = async () => { throw new Error('offline') }; await net.gpu.load()
  assert.match(net.html(), /The server does not answer/)
  const bad = makeKit(); bad.onFetch = async () => json(200, { ok: true, offer: null, policy: null, members: [] }); await bad.gpu.load()
  assert.match(bad.html(), /The server does not answer/)
  // Overlapping loads keep only the latest answer.
  let release; const gate = new Promise(r => { release = r })
  const o = makeKit(); let n = 0
  o.onFetch = async () => { n += 1; const which = n; if (which === 1) await gate; return json(200, { ...f.brief, can_manage: which === 2 }) }
  const p1 = o.gpu.load(), p2 = o.gpu.load(); await p2; release(); await p1
  assert.match(o.html(), /Manage/)
})

test('models and instances are searchable and paginated in the screen with its own redraw hook', async () => {
  const f = fixture()
  for (let i = 0; i < 6; i++) f.offer.instances.push({ ...f.offer.instances[1], id: uid(), name: 'Extra ' + i })
  const e = makeKit(); e.brief = f.brief; await e.gpu.load()
  let html = e.html()
  assert.ok(html.includes('data-gq="models"'))
  assert.ok(html.includes('data-a="ccGpuPage:models|1"'))
  assert.match(html, /1–8 of 10/)
  assert.ok(html.includes('data-a="ccGpuPage:instances|1"'))
  assert.ok(html.includes('data-a="ccGpuInstance:'))
  assert.ok(html.includes(encodeURIComponent(f.kybId)))
  const before = e.redrawCalls
  e.ctx.A.ccGpuPage('models|1')
  assert.equal(e.redrawCalls, before + 1)
  html = e.html()
  assert.ok(html.includes('m-9'))
  assert.ok(html.includes('m-10'))
  assert.equal(html.includes('Llama 3'), true, 'the policy summary/history may still name Llama 3')
  assert.equal(html.includes('data-a="ccGpuInstance:' + enc(f.kybId) + '"'), true)
  e.fireInput({ dataset: { gq: 'models' }, value: 'whisper', selectionStart: 7 })
  assert.equal(e.redrawCalls, before + 2, 'typing in the search repaints')
  html = e.html()
  assert.ok(html.includes('Whisper'))
  assert.equal(html.includes('MusicGen'), false)
  e.fireInput({ dataset: { gq: 'models' }, value: 'zzz', selectionStart: 3 })
  assert.match(e.html(), /Nothing with this word/)
})

test('policy dialog: exact selection/search, clear before/after summary, explicit confirm, double-submit guard and reload', async () => {
  const f = fixture(); const e = makeKit(); e.brief = f.brief
  e.onFetch = async call => {
    if (call.url === '/kybernos-cloud/fleet/gpu' && call.method === 'GET') return json(200, e.brief)
    if (call.method === 'POST' && call.body.confirm === false) return json(200, standardPreview(f, call.body))
    if (call.method === 'POST' && call.body.confirm === true) {
      if (call.body.policy) return json(200, { ok: true, accepted: true, kind: 'policy', policy: { ...f.policy, ...call.body.policy } })
      return json(200, { ok: true, accepted: true, kind: 'instance', instance: { ...f.instances[0], ...call.body.instance } })
    }
    return undefined
  }
  await e.gpu.load()
  e.ctx.A.ccGpuPolicy()
  assert.equal(e.ctx.MK.dlg !== null, true, 'kit redraw is hooked while the dialog is open')
  assert.match(e.dialog.title, /Team GPU rules/)
  assert.match(e.dialogHtml(), /Owners and administrators/)
  assert.equal(e.dialogHtml().includes('data-mkq="ccgpu-members"'), false, 'the member list appears only for selected members')
  assert.ok(e.dialogHtml().includes('data-mkq="ccgpu-models"'))
  assert.ok(e.dialogHtml().includes('aria-checked="true"'))
  e.ctx.A.ccGpuPick('members:listed')
  assert.ok(e.dialogHtml().includes('data-mkq="ccgpu-members"'))
  // The dialog member list is searchable/paginated and uses exact row tokens.
  e.ctx.MK.filt['ccgpu-members'] = 'bob'
  e.ctx.MK.dlg()
  assert.match(e.dialogHtml(), /Bob Durand/)
  assert.equal(e.dialogHtml().includes('Chloé Petit'), false)
  e.ctx.A.ccGpuMember('3')
  e.ctx.MK.filt['ccgpu-members'] = ''
  e.ctx.MK.pg['ccgpu-members'] = 0
  e.ctx.MK.dlg()
  assert.match(e.dialogHtml(), /Selected members · Alice Martin, Bob Durand/)
  e.ctx.MK.filt['ccgpu-models'] = 'flux'
  e.ctx.MK.dlg()
  assert.match(e.dialogHtml(), /Flux/)
  e.ctx.A.ccGpuModel('1')
  e.ctx.MK.filt['ccgpu-models'] = ''
  e.ctx.MK.pg['ccgpu-models'] = 0
  e.ctx.MK.dlg()
  e.ctx.A.ccGpuPick('kybernos:false')
  e.fireInput({ dataset: { gfield: 'max_vram_gb' }, value: '24' })
  e.fireInput({ dataset: { gfield: 'member_day_seconds' }, value: '3600' })
  e.fireInput({ dataset: { gfield: 'max_concurrent' }, value: '2' })
  assert.equal(e.posts().length, 0, 'editing the draft sends nothing')
  await e.ctx.A.ccGpuPreview()
  assert.equal(e.posts().length, 1)
  assert.deepEqual(e.posts()[0].body, {
    policy: { members: 'listed', kybernos: false, models: ['meta/Llama-3', 'flux-dev'], max_vram_gb: 24, member_day_seconds: 3600, max_concurrent: 2, listed: [{ user_id: f.by.alice.user_id, day_seconds: 1800 }, { user_id: f.by.bob.user_id, day_seconds: null }] },
    confirm: false,
  })
  const dh = e.dialogHtml()
  assert.match(dh, /Before :<\/b> Owners and administrators/)
  assert.match(dh, /After confirming :<\/b> Selected members · Alice Martin, Bob Durand/)
  assert.match(dh, /Kybernos GPU not allowed/)
  assert.match(dh, /max VRAM 24 GB/)
  assert.match(dh, /day 1 h 0 min/)
  assert.match(dh, /at once 2/)
  assert.match(e.dialog.foot, /data-a="ccGpuConfirm"/)
  assert.equal(e.dialog.foot.includes('ccGpuPreview'), false)
  assert.equal(dh.includes('ticket-1'), false, 'ticket never printed')
  // Editing after preview voids it until a new review.
  e.ctx.A.ccGpuPick('members:admins')
  assert.equal(e.dialog.foot.includes('ccGpuConfirm'), false)
  assert.match(e.dialog.foot, /data-a="ccGpuPreview"/)
  e.ctx.A.ccGpuPick('members:listed')
  await e.ctx.A.ccGpuPreview()
  const beforeConfirm = e.posts().length
  await Promise.all([e.ctx.A.ccGpuConfirm(), e.ctx.A.ccGpuConfirm()])
  assert.equal(e.posts().length, beforeConfirm + 1, 'double click sends one confirmation')
  const confirm = e.posts().at(-1)
  assert.equal(confirm.body.confirm, true)
  assert.equal(confirm.body.ticket, 'ticket-1')
  assert.deepEqual(confirm.body.policy, e.posts()[0].body.policy)
  assert.equal(e.ctx.MK.dlg, null, 'closing the dialog releases the kit redraw hook')
  assert.deepEqual(e.toasts, ['Saved'])
  assert.equal(e.reloads, 1)
  assert.ok(e.calls.filter(c => c.method === 'GET').length >= 2, 'the brief is read again after saving')
  // Invalid numeric field never posts.
  const x = makeKit(); x.brief = fixture().brief; await x.gpu.load()
  x.ctx.A.ccGpuPolicy(); x.fireInput({ dataset: { gfield: 'max_vram_gb' }, value: '0' }); await x.ctx.A.ccGpuPreview()
  assert.equal(x.posts().length, 0); assert.match(x.dialogHtml(), /Check the values entered/)
  // No-change instance dialog never posts.
  const zf = fixture(); const z = makeKit(); z.brief = zf.brief; await z.gpu.load()
  z.ctx.A.ccGpuInstance(enc(zf.kybId)); await z.ctx.A.ccGpuPreview()
  assert.equal(z.posts().length, 0); assert.match(z.dialogHtml(), /No change\./)
})

test('instance dialog: pause/shared/capacity/idle/month cap preview then apply, provider rule, refusals and stale refresh', async () => {
  const f = fixture(); const e = makeKit(); e.brief = f.brief
  let mode = 'ok'
  e.onFetch = async call => {
    if (call.url === '/kybernos-cloud/fleet/gpu' && call.method === 'GET') return json(200, e.brief)
    if (call.method !== 'POST') return undefined
    if (call.body.confirm === false) return mode === 'preview-error' ? json(200, { ok: false, error: 'gpu_month_cap_invalid' }) : json(200, standardPreview(f, call.body))
    if (mode === 'stale') return json(200, { ok: false, error: 'stale' })
    if (mode === 'uncertain') return json(200, { ok: false, error: 'uncertain' })
    if (mode === 'forbidden') return json(403, { ok: false, error: 'forbidden' })
    return json(200, { ok: true, accepted: true, kind: 'instance', instance: { ...f.instances[0], ...call.body.instance } })
  }
  await e.gpu.load()
  e.ctx.A.ccGpuInstance(enc(f.kybId))
  assert.match(e.dialog.title, /GPU controls · Team GPU/)
  assert.match(e.dialogHtml(), /Active/)
  assert.ok(e.dialogHtml().includes('data-gfield="month_cap_dollars"'))
  e.ctx.A.ccGpuPick('state:paused')
  e.ctx.A.ccGpuPick('shared:true')
  e.ctx.A.ccGpuPick('idle:600')
  e.fireInput({ dataset: { gfield: 'capacity' }, value: '4' })
  e.fireInput({ dataset: { gfield: 'month_cap_dollars' }, value: '100' })
  await e.ctx.A.ccGpuPreview()
  assert.equal(e.posts().length, 1)
  assert.deepEqual(e.posts()[0].body, { instance: { id: f.kybId, state: 'paused', shared: true, capacity: 4, idle_seconds: 600, month_cap_cents: 10000 }, confirm: false })
  const dh = e.dialogHtml()
  assert.match(dh, /Before :<\/b> Active · Administrators only · 2 tasks at once · Sleeps after 5 min · cap \$50\.00 a month/)
  assert.match(dh, /After confirming :<\/b> Paused · Shared with selected members · 4 tasks at once · Sleeps after 10 min · cap \$100\.00 a month/)
  assert.match(e.dialog.foot, /data-a="ccGpuConfirm"/)
  await e.ctx.A.ccGpuConfirm()
  const confirm = e.posts().at(-1)
  assert.deepEqual(confirm.body, { instance: { id: f.kybId, state: 'paused', shared: true, capacity: 4, idle_seconds: 600, month_cap_cents: 10000 }, confirm: true, ticket: 'ticket-1' })
  assert.equal(e.reloads, 1)
  assert.deepEqual(e.toasts, ['Saved'])

  // Non-Kybernos instance hides the cap field and never sends it.
  const own = fixture(); const o = makeKit(); o.brief = own.brief
  o.onFetch = async call => call.method === 'POST' ? json(200, standardPreview(own, call.body)) : json(200, o.brief)
  await o.gpu.load(); o.ctx.A.ccGpuInstance(enc(own.ownId))
  assert.equal(o.dialogHtml().includes('data-gfield="month_cap_dollars"'), false)
  assert.match(o.dialogHtml(), /Monthly cap: for the Kybernos GPU only/)
  o.ctx.A.ccGpuPick('state:active')
  await o.ctx.A.ccGpuPreview()
  assert.deepEqual(o.posts()[0].body, { instance: { id: own.ownId, state: 'active' }, confirm: false })

  // Local validation and server refusals.
  const postsBefore = e.posts().length
  e.ctx.A.ccGpuInstance(enc(f.kybId))
  e.fireInput({ dataset: { gfield: 'capacity' }, value: '0' })
  await e.ctx.A.ccGpuPreview()
  assert.match(e.dialogHtml(), /Check the values entered/)
  assert.equal(e.posts().length, postsBefore)
  e.ctx.A.ccGpuInstance(enc(f.kybId))
  e.fireInput({ dataset: { gfield: 'month_cap_dollars' }, value: '0.5' })
  await e.ctx.A.ccGpuPreview()
  assert.match(e.dialogHtml(), /monthly cap is between/)
  assert.equal(e.posts().length, postsBefore)
  mode = 'preview-error'
  e.ctx.A.ccGpuInstance(enc(f.kybId)); e.ctx.A.ccGpuPick('state:paused')
  await e.ctx.A.ccGpuPreview()
  assert.match(e.dialogHtml(), /monthly cap is between/)
  assert.equal(e.dialog.foot.includes('ccGpuConfirm'), false)

  // Confirmation drift: clears preview, refreshes the brief, shows a warning, no Saved/reload.
  mode = 'stale'
  const t = fixture(); const s = makeKit(); s.brief = t.brief
  s.onFetch = async call => {
    if (call.url === '/kybernos-cloud/fleet/gpu' && call.method === 'GET') return json(200, s.brief)
    if (call.body.confirm === false) return json(200, standardPreview(t, call.body))
    return json(200, { ok: false, error: 'stale' })
  }
  await s.gpu.load(); const gets = s.calls.filter(c => c.method === 'GET').length
  s.ctx.A.ccGpuInstance(enc(t.kybId)); s.ctx.A.ccGpuPick('state:paused')
  await s.ctx.A.ccGpuPreview(); await s.ctx.A.ccGpuConfirm()
  assert.match(s.dialogHtml(), /The request changed/)
  assert.ok(s.calls.filter(c => c.method === 'GET').length > gets, 'stale confirmation refreshes the data')
  assert.equal(s.dialog.foot.includes('ccGpuConfirm'), false)
  assert.equal(s.reloads, 0); assert.deepEqual(s.toasts, [])
  // Uncertain outcome likewise refreshes, never claims Saved.
  mode = 'uncertain'
  const u = fixture(); const ue = makeKit(); ue.brief = u.brief
  ue.onFetch = async call => call.method === 'GET' && call.url === '/kybernos-cloud/fleet/gpu' ? json(200, ue.brief) : call.body.confirm === false ? json(200, standardPreview(u, call.body)) : json(200, { ok: false, error: 'uncertain' })
  await ue.gpu.load(); ue.ctx.A.ccGpuInstance(enc(u.kybId)); ue.ctx.A.ccGpuPick('state:paused')
  await ue.ctx.A.ccGpuPreview(); await ue.ctx.A.ccGpuConfirm()
  assert.match(ue.dialogHtml(), /not confirmed/)
  assert.equal(ue.reloads, 0); assert.deepEqual(ue.toasts, [])
})

test('dialog close cleanup, read-only guards and no-request behavior', async () => {
  const f = fixture({ canPolicy: false, canManage: false })
  const e = makeKit(); e.brief = f.brief; await e.gpu.load()
  e.ctx.A.ccGpuPolicy()
  assert.equal(e.dialog, null, 'no policy dialog without the right')
  e.ctx.A.ccGpuInstance(enc(f.kybId))
  assert.equal(e.dialog, null, 'no instance dialog without the right')
  assert.equal(e.posts().length, 0)
  const f2 = fixture(); const x = makeKit(); x.brief = f2.brief; await x.gpu.load()
  x.ctx.A.ccGpuPolicy()
  assert.equal(typeof x.ctx.MK.dlg, 'function')
  x.ctx.A.close()
  assert.equal(x.ctx.MK.dlg, null)
})
