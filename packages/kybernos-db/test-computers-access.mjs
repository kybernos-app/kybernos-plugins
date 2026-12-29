import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { runInNewContext } from 'node:vm'

const SOURCE = readFileSync(new URL('./screens/computers-access.js', import.meta.url), 'utf8')
const uid = () => randomUUID()
const enc = encodeURIComponent
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

function makeKit() {
  const listeners = {}
  const dlgEl = { addEventListener(type, fn) { (listeners[type] ||= []).push(fn) } }
  const env = { dialog: null, dialogs: [], dialogOpen: false, toasts: [], reloads: 0, calls: [], onFetch: null, closeListeners: listeners, dlgEl }
  const ctx = {
    window: {}, LANG: 'en',
    A: {
      close() { env.dialogOpen = false; for (const fn of (listeners.close || []).splice(0)) fn({ target: dlgEl }) },
    },
    MK: { recs: {}, put: {}, open: '', filt: {}, pg: {}, busy: 0, dlg: null },
    fe: (fr, en) => ctx.LANG === 'fr' ? fr : en,
    h: esc,
    ic: (n, s = 16) => `<svg class="ic" data-ic="${n}" width="${s}" height="${s}"></svg>`,
    btnS: (action, label, cls = 'soft', icon = '') => `<button class="bt ${cls}" data-a="${esc(action)}">${icon ? ctx.ic(icon) : ''}<span>${esc(label)}</span></button>`,
    dlg(title, body, foot = '', cls = '') {
      env.dialog = { title, body, foot, cls }
      env.dialogs.push(env.dialog)
      env.dialogOpen = true
    },
    toast(text) { env.toasts.push(String(text)) },
    $: sel => sel === '#dlg' ? dlgEl : null,
    norm,
    lines: list => `<div class="rl">${list.join('')}</div>`,
    long: (key, list, line, none, n = 6, bare = 0) => {
      if (!list.length) return `<p class="hint">${none}</p>`
      const q = norm(ctx.MK.filt[key] || '')
      const filtered = q ? list.filter(x => norm(JSON.stringify(x)).includes(q)) : list
      const size = n, pages = Math.max(1, Math.ceil(filtered.length / size))
      const p = Math.max(0, Math.min(ctx.MK.pg[key] || 0, pages - 1))
      const slice = filtered.slice(p * size, p * size + size)
      const search = !bare && list.length > size ? `<label class="mkq"><input class="in" data-mkq="${esc(key)}" value="${esc(ctx.MK.filt[key] || '')}"></label>` : ''
      const pager = pages < 2 ? '' : `<div class="mkpg"><span>${p * size + 1}–${Math.min(filtered.length, (p + 1) * size)}</span><button class="ib" data-a="${esc('mkpg:' + key + '|' + (p - 1))}"${p ? '' : ' disabled'} data-k="pv${esc(key)}"></button><button class="ib" data-a="${esc('mkpg:' + key + '|' + (p + 1))}"${p < pages - 1 ? '' : ' disabled'} data-k="nx${esc(key)}"></button></div>`
      return search + ctx.lines(slice.map(line)) + pager
    },
    AbortController, AbortSignal, setTimeout, clearTimeout,
    fetch: async (url, init = {}) => {
      const call = { url: String(url), init, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined }
      env.calls.push(call)
      if (env.onFetch) {
        const custom = await env.onFetch(call)
        if (custom !== undefined) return custom
      }
      if (call.method === 'POST') return json(200, { ok: true, ticket: 'ticket-1' })
      return json(200, env.data)
    },
  }
  runInNewContext(SOURCE, ctx)
  env.ctx = ctx
  env.access = ctx.window.ccAccess({ reload: async () => { env.reloads += 1 } })
  env.open = id => env.access.open(id)
  env.html = () => { const d = env.dialog; return d ? d.title + d.body + d.foot : '' }
  env.posts = () => env.calls.filter(c => c.method === 'POST')
  return env
}

function fixture(opts = {}) {
  const ws = uid(), computerId = opts.id === undefined ? uid() : opts.id
  const people = [
    ['owner', 'owner', 'Owner One'], ['admin', 'admin', 'Admin Two'], ['alice', 'member', 'Alice Martin'],
    ['bob', 'member', 'Bob Durand'], ['chloe', 'member', 'Chloé Petit'], ['david', 'member', 'David Roux'],
    ['elodie', 'member', 'Élodie Blanc'], ['farid', 'member', 'Farid Haddad'], ['grace', 'member', 'Grace Lin'],
    ['hugo', 'member', 'Hugo Moreau'],
  ].map(([key, role, name]) => ({ key, user_id: uid(), role, name, email: key + '@example.test', status: 'active' }))
  const removed = { key: 'gone', user_id: uid(), role: 'member', name: 'Gone Person', email: 'gone@example.test', status: 'removed' }
  const byKey = Object.fromEntries(people.map(p => [p.key, p]))
  const members = [...people, removed]
  const machine = {
    ok: true, workspace_id: ws, members,
    policy: { who_creates: opts.who || 'admins', creators: opts.creators || [] },
    can_manage_policy: true,
    computer: {
      id: computerId, name: opts.name || 'Home', owner_user_id: byKey.owner.user_id,
      access: opts.access || 'some', access_members: opts.members || [byKey.alice.user_id, byKey.bob.user_id],
      can_manage: opts.canManage !== false,
    },
  }
  if (machine && opts.canManage !== false && !Array.isArray(machine.computer.access_members)) delete machine.computer.access_members
  if (machine && opts.canManage === false && opts.hideList !== false) delete machine.computer.access_members
  const policy = {
    ok: true, workspace_id: ws, members,
    policy: { who_creates: opts.who || 'chosen', creators: opts.creators || [byKey.alice.user_id] },
    can_manage_policy: opts.canPolicy !== false,
  }
  return { ws, computerId, people, byKey, removed, members, machine, policy }
}

function previewFor(machine, request) {
  if (request.id) {
    const ids = request.access === 'some' ? request.access_members : []
    return { ok: true, ticket: 'ticket-1', kind: 'computer', workspace_id: machine.ws, expiresIn: 60000, name: 'Home',
      before: { access: machine.machine.computer.access, access_members: machine.machine.computer.access_members },
      after: { access: request.access, access_members: ids } }
  }
  return { ok: true, ticket: 'ticket-1', kind: 'policy', workspace_id: machine.ws, expiresIn: 60000,
    before: { who_creates: machine.policy.policy.who_creates, creators: machine.policy.policy.creators },
    after: { who_creates: request.policy.who_creates, creators: request.policy.creators || machine.policy.policy.creators } }
}

test('machine dialog: current access and recipients, exact member selection, search/pages, summary and explicit confirm', async () => {
  const f = fixture()
  const e = makeKit()
  e.data = f.machine
  e.onFetch = async call => {
    if (call.method === 'POST' && call.body.confirm === false) return json(200, previewFor(f, call.body))
    if (call.method === 'POST' && call.body.confirm === true) return json(200, { ok: true, accepted: true, kind: 'computer', computer: { id: f.computerId, name: 'Home', access: 'some', access_members: call.body.access_members } })
    return undefined
  }
  await e.open(f.computerId)
  assert.equal(e.calls[0].url, `/kybernos-cloud/fleet/access?id=${enc(f.computerId)}`)
  assert.equal(e.calls[0].init.credentials, 'same-origin')
  assert.equal(e.calls[0].init.cache, 'no-store')
  assert.equal(e.dialog.cls, 'sm')
  assert.match(e.dialog.title, /Computer access · Home/)
  let h = e.html()
  assert.match(h, /Current access/)
  assert.match(h, /Selected members · Alice Martin, Bob Durand/)
  assert.match(h, /Owners and administrators/)
  assert.match(h, /No member|Alice Martin/)
  assert.ok(h.includes(`aria-checked="true"`))
  assert.ok(h.includes('data-mkq="ccacc-members"'), 'more than six members shows the search field')
  assert.ok(h.includes('data-a="mkpg:ccacc-members|1"'), 'pager is offered')
  for (const p of f.people) {
    assert.equal(h.includes(p.user_id), false, 'member ids are not written in the dialog')
    assert.equal(h.includes(p.email), false, 'e-mails are not written in the dialog')
  }
  assert.equal(h.includes(f.removed.name), false, 'removed members are not offered')
  assert.equal(e.posts().length, 0, 'opening reads only')

  // Page 2 shows the remaining members; search is accent-insensitive and keeps the exact row token.
  e.ctx.MK.pg['ccacc-members'] = 1
  e.ctx.MK.dlg()
  h = e.html()
  assert.match(h, /Élodie Blanc/)
  assert.match(h, /Hugo Moreau/)
  assert.ok(h.includes('data-a="ccAccessMember:6"'))
  assert.equal(h.includes('data-a="ccAccessMember:2"'), false)
  assert.ok(h.includes('data-a="mkpg:ccacc-members|0"'))
  e.ctx.MK.pg['ccacc-members'] = 0
  e.ctx.MK.filt['ccacc-members'] = 'chloe'
  e.ctx.MK.dlg()
  h = e.html()
  assert.match(h, /Chloé Petit/)
  assert.equal(h.includes('data-a="ccAccessMember:3"'), false)
  const chloeToken = h.match(/data-a="ccAccessMember:(\d+)"/)[1]
  e.ctx.MK.filt['ccacc-members'] = ''
  e.ctx.MK.dlg()
  e.ctx.A.ccAccessMember(chloeToken)
  h = e.html()
  assert.match(h, /Selected members · Alice Martin, Bob Durand, Chloé Petit/)
  assert.equal(e.posts().length, 0, 'picking a member only updates the draft')

  // Changing the access clears options but keeps the draft; switching back preserves an exact selection.
  e.ctx.A.ccAccessPick('access:admins')
  h = e.html()
  assert.match(h, /Current access[^<]*<\/b> Owners and administrators/)
  assert.equal(h.includes('data-mkq="ccacc-members"'), false)
  e.ctx.A.ccAccessPick('access:some')
  h = e.html()
  assert.ok(h.includes(chloeToken))
  assert.match(h, /Chloé Petit/)
  assert.equal(e.posts().length, 0)

  // Preview: explicit POST confirm:false, clear before/after summary, and a separate Confirm button.
  await e.ctx.A.ccAccessPreview()
  const preview = e.posts().at(-1)
  assert.equal(preview.url, '/kybernos-cloud/fleet/access/set')
  assert.equal(preview.init.credentials, 'same-origin')
  assert.equal(preview.init.headers['content-type'], 'application/json')
  assert.deepEqual(preview.body, { id: f.computerId, access: 'some', access_members: [f.byKey.alice.user_id, f.byKey.bob.user_id, f.byKey.chloe.user_id], confirm: false })
  h = e.html()
  assert.match(h, /Before :<\/b> Selected members · Alice Martin, Bob Durand/)
  assert.match(h, /After confirming :<\/b> Selected members · Alice Martin, Bob Durand, Chloé Petit/)
  assert.match(e.dialog.foot, /data-a="ccAccessConfirm"/)
  assert.equal(e.dialog.foot.includes('ccAccessPreview'), false)
  assert.equal(e.dialog.foot.includes('ticket-1'), false, 'the ticket is never shown in the page')
  assert.equal(e.posts().length, 1)

  // Changing a member after preview voids it: a fresh review is required.
  e.ctx.A.ccAccessMember(chloeToken)
  assert.equal(e.html().includes('After confirming'), false)
  assert.match(e.dialog.foot, /data-a="ccAccessPreview"/)
  assert.equal(e.dialog.foot.includes('ccAccessConfirm'), false)
  e.ctx.A.ccAccessMember(chloeToken)
  await e.ctx.A.ccAccessPreview()
  await e.ctx.A.ccAccessConfirm()
  const confirm = e.posts().at(-1)
  assert.deepEqual(confirm.body, { id: f.computerId, access: 'some', access_members: [f.byKey.alice.user_id, f.byKey.bob.user_id, f.byKey.chloe.user_id], confirm: true, ticket: 'ticket-1' })
  assert.equal(e.posts().length, 3)
  assert.equal(e.reloads, 1)
  assert.deepEqual(e.toasts, ['Saved'])
  assert.equal(e.ctx.MK.dlg, null, 'closing the dialog releases the kit redraw hook')
})

test('policy dialog (no id): who-creates policy, existing creators, exact member change and confirm body', async () => {
  const f = fixture({ policy: true, who: 'chosen', creators: [] })
  const formerId = uid()
  f.policy.policy.creators = [f.byKey.alice.user_id, formerId]
  const e = makeKit()
  e.data = f.policy
  e.onFetch = async call => {
    if (call.method === 'POST' && call.body.confirm === false) return json(200, previewFor(f, call.body))
    if (call.method === 'POST' && call.body.confirm === true) return json(200, { ok: true, accepted: true, kind: 'policy', policy: { who_creates: call.body.policy.who_creates, creators: call.body.policy.creators || f.policy.policy.creators } })
    return undefined
  }
  await e.open()
  assert.equal(e.calls[0].url, '/kybernos-cloud/fleet/access', 'policy omits the id query')
  assert.match(e.dialog.title, /Who can create a computer/)
  let h = e.html()
  assert.match(h, /Selected members · Alice Martin, Former member/)
  assert.equal(h.includes(formerId), false, 'a former member is named without its account id')
  e.ctx.MK.pg['ccacc-members'] = 1
  e.ctx.MK.dlg()
  h = e.html()
  assert.match(h, /Former member/)
  const synthetic = [...h.matchAll(/data-a="ccAccessMember:(\d+)"/g)].map(m => m[1]).at(-1)
  e.ctx.A.ccAccessMember(synthetic)
  h = e.html()
  assert.match(h, /<b>Who creates :<\/b> Selected members · Alice Martin<\/p>/)
  e.ctx.MK.pg['ccacc-members'] = 0
  e.ctx.MK.dlg()

  // Switching away from chosen sends only who_creates, so hidden creators are not overwritten.
  e.ctx.A.ccAccessPick('who:any')
  h = e.html()
  assert.match(h, /Who creates :<\/b> Everyone/)
  assert.equal(h.includes('data-mkq="ccacc-members"'), false)
  await e.ctx.A.ccAccessPreview()
  const first = e.posts()[0]
  assert.deepEqual(first.body, { policy: { who_creates: 'any' }, confirm: false })
  h = e.html()
  assert.match(h, /Before :<\/b> Selected members · Alice Martin, Former member/)
  assert.match(h, /After confirming :<\/b> Everyone/)
  e.ctx.A.ccAccessPick('who:chosen')
  h = e.html()
  assert.match(h, /Selected members · Alice Martin/, 'the draft still holds the exact choice')
  await e.ctx.A.ccAccessPreview()
  assert.deepEqual(e.posts()[1].body, { policy: { who_creates: 'chosen', creators: [f.byKey.alice.user_id] }, confirm: false })
  await e.ctx.A.ccAccessConfirm()
  assert.deepEqual(e.posts()[2].body, { policy: { who_creates: 'chosen', creators: [f.byKey.alice.user_id] }, confirm: true, ticket: 'ticket-1' })
  assert.equal(e.reloads, 1)
  assert.equal(e.toasts.at(-1), 'Saved')
})

test('French dialog speaks tu, escapes hostile text and keeps read-only/account data out of the DOM', async () => {
  const f = fixture({ name: '<img src=x onerror=alert(1)>', canManage: false })
  const e = makeKit()
  e.data = f.machine
  e.ctx.LANG = 'fr'
  await e.open(f.computerId)
  let h = e.html()
  assert.match(h, /Accès à l’ordinateur · &lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(h, /Accès actuel :<\/b> Membres choisis · destinataires non communiqués/)
  assert.match(h, /Tu ne peux pas modifier cet accès\./)
  assert.match(h, /Fermer/)
  assert.equal(/<img src=x/.test(h), false)
  assert.equal(h.includes('<script>alert(1)</script>'), false)
  assert.equal(/\b(vous|votre|vos)\b/i.test(h), false, 'French uses tu')
  assert.equal(h.includes('ccAccessPreview'), false, 'read-only has no review button')
  assert.equal(h.includes('ccAccessConfirm'), false)
  for (const p of f.people) assert.equal(h.includes(p.user_id), false)

  const editable = makeKit()
  editable.ctx.LANG = 'fr'
  const f2 = fixture()
  f2.machine.members[2].name = '<script>alert(1)</script>'
  editable.data = f2.machine
  await editable.open(f2.computerId)
  const h2 = editable.html()
  assert.equal(h2.includes('<script>alert(1)</script>'), false)
  assert.equal(h2.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true)

  // A refusal code is translated; an arbitrary server message is never reflected into the page.
  const bad = makeKit()
  bad.ctx.LANG = 'fr'
  bad.onFetch = async () => json(403, { ok: false, error: 'forbidden' })
  await bad.open()
  assert.match(bad.html(), /Tu ne peux pas modifier cet accès\./)
  assert.match(bad.html(), /Réessayer/)
  bad.onFetch = async () => json(500, { ok: false, error: '<img src=x onerror=1>' })
  await bad.ctx.A.ccAccessRefresh()
  assert.equal(bad.html().includes('<img src=x'), false)
  assert.match(bad.html(), /La demande n’a pas abouti\./)
})

test('refusals, drift refresh, uncertain writes, validation and double-submit guard', async () => {
  // Preview refusal is shown in plain words and leaves no confirm button.
  const f = fixture()
  const e = makeKit()
  e.data = f.machine
  let mode = 'preview-error'
  let ticket = 0
  e.onFetch = async call => {
    if (call.method !== 'POST') return undefined
    if (call.body.confirm === false && mode === 'preview-error') return json(200, { ok: false, error: 'not_a_member' })
    if (call.body.confirm === false) { ticket += 1; return json(200, { ...previewFor(f, call.body), ticket: 'ticket-' + ticket }) }
    if (mode === 'stale') return json(409, { ok: false, error: 'stale' })
    if (mode === 'uncertain') return json(200, { ok: false, error: 'uncertain' })
    return json(200, { ok: true, accepted: true, kind: 'computer', computer: { id: f.computerId, name: 'Home', access: 'some', access_members: call.body.access_members } })
  }
  await e.open(f.computerId)
  await e.ctx.A.ccAccessPreview()
  assert.match(e.html(), /no longer a member of the team/)
  assert.equal(e.dialog.foot.includes('ccAccessConfirm'), false)
  assert.equal(e.dialog.foot.includes('ccAccessPreview'), true)
  assert.equal(e.posts().length, 1)

  // Local validation: `some` with no selected member never sends a POST.
  const empty = fixture({ members: [] })
  const z = makeKit()
  z.data = empty.machine
  await z.open(empty.computerId)
  await z.ctx.A.ccAccessPreview()
  assert.match(z.html(), /Choose at least one member/)
  assert.equal(z.posts().length, 0)

  // Drift on confirm: discards the ticket, refreshes the read and shows the new current access.
  mode = 'stale'
  await e.ctx.A.ccAccessPreview()
  const beforeGets = e.calls.filter(c => c.method === 'GET').length
  f.machine.computer.access = 'admins'
  f.machine.computer.access_members = []
  await e.ctx.A.ccAccessConfirm()
  assert.match(e.html(), /The request changed\. Review the summary again before confirming\./)
  assert.ok(e.calls.filter(c => c.method === 'GET').length > beforeGets, 'stale confirmation pulls fresh state')
  assert.match(e.html(), /Current access :<\/b> Owners and administrators/)
  assert.equal(e.dialog.foot.includes('ccAccessConfirm'), false)
  assert.equal(e.reloads, 0)
  assert.deepEqual(e.toasts, [])

  // Uncertain write outcome refreshes too, never claims Saved and never retries.
  mode = 'uncertain'
  f.machine.computer.access = 'some'; f.machine.computer.access_members = [f.byKey.alice.user_id]
  await e.open(f.computerId)
  await e.ctx.A.ccAccessPreview()
  const postsBefore = e.posts().length
  await e.ctx.A.ccAccessConfirm()
  assert.equal(e.posts().length, postsBefore + 1)
  assert.match(e.html(), /The save is not confirmed/)
  assert.equal(e.reloads, 0)
  assert.deepEqual(e.toasts, [])

  // Network failure on GET shows the plain message; Retry reads again.
  const net = makeKit()
  let fail = true
  net.data = fixture({ policy: true }).policy
  net.onFetch = async () => { if (fail) throw new Error('offline'); return undefined }
  await net.open()
  assert.match(net.html(), /The server does not answer\./)
  assert.match(net.html(), /Try again/)
  assert.equal(net.html().includes('Who can create'), true)
  fail = false
  await net.ctx.A.ccAccessRefresh()
  assert.match(net.html(), /Who creates :<\/b> Selected members/)

  // Double submit: the second click during the first POST is ignored.
  const d = fixture({ policy: true, who: 'admins', creators: [] })
  const guard = makeKit()
  guard.data = d.policy
  let release
  const hold = new Promise(resolve => { release = resolve })
  guard.onFetch = async call => {
    if (call.method === 'GET') return undefined
    if (call.body.confirm === false) return json(200, { ok: true, ticket: 't-one', kind: 'policy', before: { who_creates: 'admins', creators: [] }, after: { who_creates: 'any', creators: [] } })
    await hold
    return json(200, { ok: true, accepted: true, kind: 'policy', policy: { who_creates: 'any', creators: [] } })
  }
  await guard.open()
  guard.ctx.A.ccAccessPick('who:any')
  await guard.ctx.A.ccAccessPreview()
  const first = guard.ctx.A.ccAccessConfirm()
  const second = guard.ctx.A.ccAccessConfirm()
  release()
  await Promise.all([first, second])
  assert.equal(guard.calls.filter(c => c.method === 'POST' && c.body.confirm === true).length, 1, 'one confirmation POST')
  assert.equal(guard.reloads, 1)
})

test('dialog close releases MK.dlg and reopening with a new scope works', async () => {
  const f = fixture({ policy: true, who: 'admins', creators: [] })
  const e = makeKit()
  e.data = f.policy
  await e.open()
  assert.equal(typeof e.ctx.MK.dlg, 'function')
  assert.equal(e.ctx.MK.filt['ccacc-members'], '')
  e.ctx.A.close()
  assert.equal(e.ctx.MK.dlg, null)
  e.data = f.machine
  await e.open(f.computerId)
  assert.equal(typeof e.ctx.MK.dlg, 'function')
  assert.match(e.dialog.title, /Computer access · Home/)
  assert.equal(e.ctx.MK.pg['ccacc-members'], 0)
  e.ctx.A.close()
  assert.equal(e.ctx.MK.dlg, null)
})
