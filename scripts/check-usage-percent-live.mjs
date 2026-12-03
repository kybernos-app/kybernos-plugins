// What the app says about the use of the Kybernos plan, on a REAL page: a percentage, never dollars (owner's decision of 2026-11-30). Money a person pays or types
// (prices, added budget, a cap) stays in dollars.
//
//   source scripts/sandbox/env.sh && node scripts/check-usage-percent-live.mjs [--shots <dir>] [--keep]
//
// Same set-up as scripts/check-pay-live.mjs (see scripts/pay-live-kit.mjs): the page, the host routes and every click are real, the Kybernos server is a stand-in
// that this script puts in each state. Screens: the account menu, « My subscription », the budget card above the message box, the team's account card (extra
// budget), the usage chip of the chat and Settings › Usage.
import { goToSettingsPage, openSettings } from './live-page.mjs'
import { ACME, PERSONAL as P } from './fake-kybernos.mjs'
import { ownModelFirst, runPayLive } from './pay-live-kit.mjs'

// The run starts on a model of the person's own and puts it back.
ownModelFirst()
process.on('exit', ownModelFirst)

/** The balance the plan route says for the personal space (dollars as text), or null: the other stand-in answers. */
const stand = { balance: null, blocked: false }
const TEAM_PLAN = {
  source: 'subscription', status: 'active', plan: { key: 'team', name: 'Team', kind: 'team' }, level: '1-5 seats', seats: 5, credit_balance_usd: '40.00', credit_balance_credits: 4000,
  extra: { cap_usd: '20.00', used_usd: '7.50', left_usd: '12.50', source: 'member', used_by_pot: { models: '6.00', cloud: '1.50', connectors: '0.00' } },
}
const planRoutes = (call, sent, reply, req, res) => {
  // A model's answer, so that a chat can have a turn: the usage chip speaks of the model that was last used.
  if (call.method === 'POST' && call.path.endsWith('/chat/completions')) {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const chunk = (delta, finish, usage) => res.write('data: ' + JSON.stringify({ id: 'c-1', object: 'chat.completion.chunk', created: 0, model: sent.model, choices: [{ index: 0, delta, finish_reason: finish }], ...(usage === undefined ? {} : { usage }) }) + '\n\n')
    chunk({ role: 'assistant', content: 'Bonjour.' }, null)
    chunk({}, 'stop', { prompt_tokens: 1200, completion_tokens: 12, total_tokens: 1212 })
    res.end('data: [DONE]\n\n')
    return true
  }
  if (call.method !== 'GET') return false
  if (call.path === '/v1/workspaces/' + ACME.id + '/plan') { reply(200, TEAM_PLAN); return true }
  if (call.path === '/v1/workspaces/' + P.id + '/plan' && stand.balance !== null) {
    reply(200, { source: 'none', status: 'active', plan: { key: 'free', name: 'Free', kind: 'free' }, level: null, seats: 1, credit_balance_usd: stand.balance, credit_balance_credits: 0, ...(stand.blocked ? { payment_blocked: true } : {}) })
    return true
  }
  return false
}

await runPayLive(async ({ billing, page, check, section, val, pressKey, until, press, kb, exists, seen, gone, text, settle, shot, reload, size, scheme, language, openMenu, pickModel, switchScheme, checkLayout, sleep }) => {
  const MENU = '.kbfp-menu'
  const SUB = kb('subscription')
  const ALERT = kb('budget-alert')
  const MODEL = 'Kybernos Glm'
  const post = (path, body) => val(`fetch(${JSON.stringify(path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.status)`)
  // The account and the plan are read again from the stand-in (the host keeps the budgets for a moment, the page the « Later » answered), then the page.
  const fresh = async () => {
    await post('/kybernos-cloud/refresh', {})
    await val(`fetch('/kybernos-cloud/budgets?fresh=1').then((r) => { localStorage.removeItem('kybernos-cloud.budgetLater'); return r.status })`)
    await reload()
  }
  const state = async ({ plan = null, gift = '0.32', added = '0.00', pots = null, balance = null, blocked = false }) => {
    if (plan === null) billing.unsubscribe(); else billing.subscribe(plan, 'month')
    Object.assign(billing, { gift, added, pots })
    stand.balance = balance
    stand.blocked = blocked
    await fresh()
  }
  const dollars = /\$/
  const menuShot = async (name) => {
    await openMenu()
    await until(async () => (await exists(MENU + ' ' + kb('menu-budget'))) || billing.old === true, 8000)
    await settle()
    const line = await text(MENU + ' ' + kb('menu-budget'))
    if (line !== null) {
      // The menu is narrow: a line whose end is cut off says nothing.
      const cut = await val(`(() => { const e = document.querySelector('${MENU} ${kb('menu-budget')}'); return [e, ...e.querySelectorAll('*')].some((x) => getComputedStyle(x).textOverflow === 'ellipsis' && x.scrollWidth > x.clientWidth) })()`)
      check(name + ': the line is not cut off', cut === false, line)
    }
    await shot(name)
    await pressKey('Escape')
    await gone(MENU)
    return line
  }
  const subShot = async (name) => {
    await openMenu()
    await press(MENU + ' ' + kb('menu-subscription'))
    await seen(SUB + ' ' + kb('sub-usage') + ', ' + SUB + ' ' + kb('sub-error'))
    await settle()
    const usage = await text(SUB + ' ' + kb('sub-usage'))
    const lines = await val(`Array.from(document.querySelectorAll('${SUB} .kbmysub-use')).map((e) => ({ id: e.getAttribute('data-kb'), words: e.innerText.replace(/[\\u00a0\\u202f]/g, ' ').replace(/\\s+/g, ' ').trim(), bar: e.querySelector('[role="progressbar"]') ? Number(e.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')) : null }))`)
    await shot(name)
    await press(kb('sub-close'))
    await gone(SUB)
    return { usage, lines: Array.isArray(lines) ? lines : [] }
  }
  const lineOf = (sub, id) => sub.lines.filter((l) => l.id === 'sub-use-' + id)[0] || { words: '', bar: null }

  await size(1280, 713)
  await scheme('dark')
  await language('kybernos')
  check('(the dark scheme is on)', await switchScheme('dark'))

  section('Free: 0,32 $ left of a welcome budget of 0,50 $')
  await state({ gift: '0.32' })
  let line = await menuShot('01-menu-free')
  check('menu: the welcome budget in percent', /Budget offert : 36 % utilisés/.test(line) && !dollars.test(line), line)
  let sub = await subShot('02-subscription-free')
  check('subscription: 36 % used, no dollars', /36 % utilisés/.test(lineOf(sub, 'welcome').words) && !dollars.test(sub.usage) && lineOf(sub, 'welcome').bar === 36, sub)

  section('Free, almost nothing left: the card above the message box')
  await state({ gift: '0.08' })
  check('the chat takes a Kybernos model from the picker', await pickModel(MODEL), await text('.kbmsl-trigger'))
  await seen(ALERT)
  await settle()
  let words = await text(ALERT)
  check('the card says it in percent', /84 %/.test(words) && !dollars.test(words), words)
  await shot('03-alert-free-low')
  line = await menuShot('04-menu-free-low')
  check('menu: 84 % used', /84 % utilisés/.test(line) && !dollars.test(line), line)

  section('Free, welcome budget used up')
  await state({ gift: '0.00' })
  line = await menuShot('05-menu-free-over')
  check('menu: said as finished', /Budget offert : fini/.test(line) && !dollars.test(line), line)
  sub = await subShot('06-subscription-free-over')
  check('subscription: finished, bar full', /fini/.test(lineOf(sub, 'welcome').words) && lineOf(sub, 'welcome').bar === 100 && !dollars.test(sub.usage), sub)

  section('Free with bought budget: money stays in dollars, the welcome budget in percent')
  await state({ gift: '0.10', added: '5.10' })
  line = await menuShot('07-menu-free-added')
  check('menu: the added money in dollars, without the welcome budget in it', /Budget ajouté : 5,10 \$/.test(line), line)
  sub = await subShot('08-subscription-free-added')
  check('subscription: 80 % of the welcome budget used, and the added money in dollars', /80 % utilisés/.test(lineOf(sub, 'welcome').words) && !dollars.test(lineOf(sub, 'welcome').words) && /5,10 \$/.test(lineOf(sub, 'added').words), sub)

  section('A subscriber: each monthly budget in percent')
  await state({ plan: 'solo', gift: null, pots: { state: 'ok', spent: '9.10', cloud: { spent: '0.75' } } })
  line = await menuShot('09-menu-subscriber')
  check('menu: the AI budget in percent', /Budget IA : 70 % utilisés/.test(line) && !dollars.test(line), line)
  sub = await subShot('10-subscription-subscriber')
  check('subscription: 70 %, 25 %, 0 %', /70 % utilisés/.test(lineOf(sub, 'models').words) && /25 % utilisés/.test(lineOf(sub, 'cloud').words) && /0 % utilisés/.test(lineOf(sub, 'connectors').words), sub)
  check('subscription: no dollars in the usage card, bars as long as the shares', !dollars.test(sub.usage) && lineOf(sub, 'models').bar === 70 && lineOf(sub, 'cloud').bar === 25 && lineOf(sub, 'connectors').bar === 0, sub)

  section('A subscriber past the month\'s budget: the text may pass 100 %, the bar stops')
  await state({ plan: 'solo', gift: null, pots: { state: 'exhausted', spent: '14.20' } })
  sub = await subShot('11-subscription-over')
  check('109 %, bar at 100', /109 % utilisés/.test(lineOf(sub, 'models').words) && lineOf(sub, 'models').bar === 100 && !dollars.test(sub.usage), sub)
  line = await menuShot('12-menu-over')
  check('menu: 109 %', /109 % utilisés/.test(line) && !dollars.test(line), line)

  section('A subscriber paying from added budget')
  await state({ plan: 'solo', gift: null, added: '5.00', pots: { state: 'added', spent: '13.00' } })
  line = await menuShot('13-menu-subscriber-added')
  check('menu: the added balance in dollars', /Budget ajouté : 5 \$/.test(line), line)

  section('The usage chip of the chat and Settings › Usage')
  // The balance rows as the DOM has them (never read off a picture): each row's words or null, and how many separators the strip holds.
  const rowsOf = (scope) => val(`(() => { const s = document.querySelector('${scope}'); if (!s) return null; const r = (k) => { const e = s.querySelector('[data-kb="kybernos-usage-' + k + '"]'); return e === null ? null : e.innerText.replace(/[\\u00a0\\u202f]/g, ' ').replace(/\\s+/g, ' ').trim() }; return { added: r('added'), gift: r('gift'), seps: s.querySelectorAll('.kbus-sep').length } })()`)
  const last = { page: null }
  const popup = async (name) => {
    check('the chat takes a Kybernos model from the picker', await pickModel(MODEL), await text('.kbmsl-trigger'))
    if (!(await exists(kb('kybernos-usage-pill')))) {
      await press('[contenteditable="true"], textarea')
      await page.send('Input.insertText', { text: 'Bonjour' })
      await pressKey('Enter')
    }
    check('the chat has its usage chip', await until(() => exists(kb('kybernos-usage-pill')), 20000))
    // A chat keeps its tools folded by default: they are shown as « Show chat tools » shows them.
    await val(`document.documentElement.setAttribute('data-kb-chat-fold', '0')`)
    await sleep(2000) // the other chips arrive one by one and move this one
    await press(kb('kybernos-usage-pill'))
    await seen(kb('kybernos-usage-card'))
    await until(async () => /(ajouté|offert|Crédit)/.test((await text(kb('kybernos-usage-card'))) || ''), 6000)
    await settle()
    const t = await text(kb('kybernos-usage-card'))
    await shot(name)
    await pressKey('Escape')
    return t
  }
  const usagePage = async (name) => {
    if ((await openSettings(page, { tries: 3 })) !== true) { check('Settings open', false); return '' }
    await goToSettingsPage(page, /^(Usage|Utilisation)$/, { marker: `document.querySelector('[data-kb="kybernos-usage-page"]') !== null`, markerMs: 10000 })
    await until(() => val(`(() => { const d = document.querySelector('[data-kb="kybernos-usage-details"]'); if (!d) return false; d.open = true; return /(ajouté|offert|Crédit)/.test(d.innerText) })()`), 8000)
    await val(`(() => { const d = document.querySelector('[data-kb="kybernos-usage-details"]'); if (d) d.scrollIntoView({ block: 'start' }) })()`)
    await settle()
    const t = await text(kb('kybernos-usage-details'))
    last.page = await rowsOf(kb('kybernos-usage-details'))
    await shot(name)
    await reload()
    return t
  }
  // A wider window: with every chat tool shown, the chip sits far right and its card would be cut off at 1280.
  await size(1680, 760)
  await state({ gift: '0.32', balance: '0.32' })
  words = await popup('14-usage-chip-free')
  check('chip: the welcome budget in percent, no credit, no dollars', /Budget offert/.test(words) && /36 %/.test(words) && !dollars.test(words) && !/rédit/.test(words), words)
  words = await usagePage('15-usage-page-free')
  check('page: the welcome budget in percent, no credit', /Budget offert/.test(words) && /36 %/.test(words) && !/rédit/i.test(words), words)
  await state({ gift: '0.10', added: '5.10', balance: '5.20' })
  words = await popup('16-usage-chip-added')
  check('chip: the welcome budget in percent and the added money in dollars, no credit', /Budget offert/.test(words) && /80 %/.test(words) && /Budget ajouté/.test(words) && /5,10/.test(words) && !/rédit/.test(words), words)

  // UX-08: the added budget is prepaid money, not a rolling quota. A balance of zero draws no row (and no empty strip around it), a positive one does, and a blocked payment
  // keeps the row at zero, because « $0.00 » is then the reason the person is stopped. (The chip of the chat is not read here: it does not mount in the sandbox, with or without this change.)
  section('UX-08: the added budget at zero, positive, and with the payment blocked (Settings › Usage, read in the DOM)')
  await state({ plan: 'solo', gift: null, balance: '0.00' })
  words = await usagePage('24-usage-page-zero')
  check('page, balance zero: no added-budget row', last.page !== null && last.page.added === null, last.page)
  check('page, balance zero: the words do not say « Budget ajouté »', !/Budget ajouté/.test(words), words)
  await state({ plan: 'solo', gift: null, balance: '0.00', blocked: true })
  words = await usagePage('25-usage-page-zero-blocked')
  check('page, balance zero, payment blocked: the row stays, « $0.00 »', last.page !== null && /Budget ajouté.*0,00/.test(String(last.page.added)), last.page)
  await state({ plan: 'solo', gift: null, balance: '12.00' })
  words = await usagePage('26-usage-page-positive')
  check('page, balance positive: the row is there', last.page !== null && /Budget ajouté.*12,00/.test(String(last.page.added)), last.page)

  await size(1280, 713)
  section('A team space: the extra budget as a share of its cap')
  billing.unsubscribe()
  stand.balance = null
  check('the app stands in the team', (await post('/kybernos-cloud/space/active', { workspace_id: ACME.id })) === 200)
  await reload()
  await val(`window.dispatchEvent(new Event('kybernos-cloud:open'))`)
  await until(() => val(`/Budget extra/.test((document.querySelector('.kbc-rows') || {}).innerText || '')`), 8000)
  await settle()
  const row = await val(`(() => { const r = Array.from(document.querySelectorAll('.kbc-row')).find((x) => /Budget extra/.test(x.innerText)); if (!r) return null; const v = r.querySelector('.kbc-v'); return { value: v.innerText.replace(/[\\u00a0\\u202f]/g, ' '), hint: String(v.title).replace(/[\\u00a0\\u202f]/g, ' ') } })()`)
  await shot('17-team-extra-budget')
  check('extra budget: 38 % of the cap, the cap and what is left as money', row !== null && /38 % utilisés sur \$20\.00/.test(row.value) && /\$12\.50 restants/.test(row.value), row)
  check('its parts in percent of the cap', row !== null && /Modèles 30 %/.test(row.hint) && /Cloud 8 %/.test(row.hint) && /Connecteurs 0 %/.test(row.hint) && !dollars.test(row.hint), row)
  await pressKey('Escape')
  await post('/kybernos-cloud/space/active', { workspace_id: P.id })

  section('A server that gives nothing to compute a percentage')
  billing.old = true
  // The host keeps its last answer about the budgets for twenty seconds.
  await sleep(21000)
  await fresh()
  line = await menuShot('18-menu-no-data')
  check('menu: no budget line', line === null, line)
  sub = await subShot('19-subscription-no-data')
  check('subscription: no figure', sub.lines.length === 0, sub)
  billing.old = false

  section('English, Arabic (right to left) and a narrow window')
  for (const [lang, tag] of [['en', 'en'], ['ar', 'ar']]) {
    if (lang === 'ar') {
      // The test page keeps the language packs off the disk: the one the app ships is put where the translator reads it.
      await val(`fetch('/kybernos/i18n-store?id=ar').then((r) => r.json()).then((j) => { localStorage.setItem('kybernos.i18n.ar', JSON.stringify(j.pack.kb)); return true })`)
    }
    await language(lang)
    await state({ plan: 'solo', gift: null, pots: { state: 'ok', spent: '9.10', cloud: { spent: '0.75' } } })
    line = await menuShot('20-menu-subscriber-' + tag)
    check(tag + ' menu: 70, in percent, no dollars', typeof line === 'string' && /70/.test(line) && /%|٪/.test(line) && !dollars.test(line), line)
    sub = await subShot('21-subscription-subscriber-' + tag)
    check(tag + ' subscription: percent, no dollars', typeof sub.usage === 'string' && /70/.test(sub.usage) && !dollars.test(sub.usage), sub)
    await state({ gift: '0.08' })
    await pickModel(MODEL)
    await seen(ALERT)
    await settle()
    words = await text(ALERT)
    check(tag + ' card: percent, no dollars', typeof words === 'string' && /84/.test(words) && !dollars.test(words), words)
    await shot('22-alert-free-low-' + tag)
  }
  await language('kybernos')
  await state({ plan: 'solo', gift: null, pots: { state: 'exhausted', spent: '14.20', cloud: { spent: '0.75' } } })
  await openMenu()
  await press(MENU + ' ' + kb('menu-subscription'))
  await seen(SUB + ' ' + kb('sub-usage'))
  // The window is narrowed with the page open (the menu is not reachable at this width without the sidebar).
  await size(390, 760)
  await checkLayout('narrow subscription', SUB)
  await shot('23-subscription-narrow')
  await press(kb('sub-close'))
  await size(1280, 713)
}, { spaces: [P, ACME], routes: planRoutes })
