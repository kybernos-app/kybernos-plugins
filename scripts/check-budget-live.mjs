// The budget alerts above the message box, a change of plan and the budget line of the account menu on a REAL page (mock-up v6, lot C).
//
//   source scripts/sandbox/env.sh && node scripts/check-budget-live.mjs [--shots /tmp/shots] [--keep]
//
// Same set-up as scripts/check-pay-live.mjs (see scripts/pay-live-kit.mjs): the page, the host routes and every click are real; the Kybernos server is a stand-in
// that this script puts in each state (`billing.gift`, `billing.pots`, `billing.subscribe`). The chat is given one of the stand-in's models with the model picker,
// because the alert only speaks of the budgets that model is paid from.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PERSONAL as P } from './fake-kybernos.mjs'
import { runPayLive } from './pay-live-kit.mjs'

const DAY = 86400000
// The run starts on a model of the person's own: the sandbox keeps the last model picked, for its chats and for new ones. Both are put back (the sandbox's own files only).
const OWN_MODEL = { provider: 'opencode-go', model: 'deepseek-v4.1-flash' }
const patchFile = join(process.env.DSH_HOME || '', 'profiles', 'web', 'cordis.patch.yml')
const ownModelFirst = () => {
  if (!patchFile.includes('.kybernos-sandbox') || !existsSync(patchFile)) return
  for (const dir of [join('sessions'), join('storages', 'session_projcache')]) rmSync(join(process.env.DSH_HOME, dir), { recursive: true, force: true })
  const before = readFileSync(patchFile, 'utf8')
  const after = before.replace(/(- id: agent-default-model\n(?:  .*\n)*?    provider: ).*(\n    model: ).*/, '$1' + OWN_MODEL.provider + '$2' + OWN_MODEL.model)
  if (after !== before) writeFileSync(patchFile, after)
}
ownModelFirst()
process.on('exit', ownModelFirst)

await runPayLive(async ({ billing, fake, page, check, section, openedByHost, val, pressKey, until, press, kb, exists, seen, gone, text, onScreen, settle, shot, reload, size, scheme, language, openMenu, openBySeam, offersReady, closePage, switchScheme, checkLayout, checkContrast, sleep }) => {
  const ALERT = kb('budget-alert')
  const ALERT_TEXTS = [ALERT + ' .kbba-title', ALERT + ' .kbba-text', ALERT + ' .kbba-btn:first-child', ALERT + ' .kbba-btn:last-child']
  const ASK = kb('pay-ask')
  const attr = (sel, name) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.getAttribute(${JSON.stringify(name)}) : null })()`)
  const kind = () => attr(ALERT, 'data-kind')
  const alertIs = async (want) => (await until(async () => (await kind()) === want, 12000)) === true
  const buttons = (sel) => val(`Array.from(document.querySelectorAll(${JSON.stringify(sel + ' button')})).map((b) => b.getAttribute('data-kb') + ':' + b.innerText.replace(/[\\u00a0\\u202f]/g, ' ').trim())`)
  // The account is read again, as after a payment: the alert follows at once.
  const again = () => val(`window.dispatchEvent(new Event('kybernos-cloud:profile-changed'))`)
  // The model picker of the message box, as a person uses it.
  const pickModel = async (name) => {
    const current = await text('.kbmsl-trigger')
    if (current === name) return true
    await press('.kbmsl-trigger')
    await settle()
    const mark = () => val(`(() => { const e = Array.from(document.querySelectorAll('button, [role="option"], [role="menuitem"], div')).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 150 && r.height > 0 && r.height < 60 && (x.innerText || '').trim().split('\\n')[0] === ${JSON.stringify(name)} })[0]; if (!e) return false; e.setAttribute('data-x-model', ${JSON.stringify(name)}); return true })()`)
    if ((await until(mark, 4000)) !== true) {
      await page.send('Input.insertText', { text: name })
      await settle()
      await until(mark, 4000)
    }
    await press('[data-x-model="' + name + '"]')
    const picked = (await until(async () => (await text('.kbmsl-trigger')) === name, 6000)) === true
    if (await exists('.kbmsl-menu')) await pressKey('Escape')
    return picked
  }
  const KYBERNOS_MODEL = 'Kybernos Glm'
  const above = () => val(`(() => { const a = document.querySelector('${ALERT}'); const t = document.querySelector('[contenteditable="true"], textarea'); if (!a || !t) return null; const r = a.getBoundingClientRect(); const c = t.getBoundingClientRect(); let box = t; while (box.parentElement && !/(^| )[^ ]*_card( |$)/.test(String(box.className))) box = box.parentElement; const b = box.getBoundingClientRect(); return { above: r.bottom <= c.top + 1, left: r.left >= 0, right: r.right <= window.innerWidth, top: r.top >= 0, edges: [Math.round(r.left - b.left), Math.round(b.right - r.right)] } })()`)
  const checkPlace = async (label, aligned = true) => { const p = await above(); check(label + ': above the message box, inside the window' + (aligned ? ', as wide as it' : ''), p !== null && p.above === true && p.left === true && p.right === true && p.top === true && (aligned === false || p.edges.every((e) => Math.abs(e) <= 4)), p) }
  const subscriber = async (level, interval, pots) => { billing.subscribe(level, interval); billing.pots = pots === undefined ? null : pots; billing.added = '0.00'; await again() }
  const inDays = (n) => new Date(Date.now() + n * DAY).toISOString()
  const changesSent = () => billing.changes[billing.changes.length - 1]

  await size(1280, 713)
  await scheme('dark')
  billing.gift = '0.08'
  await language('kybernos')
  check('(the dark scheme is on)', await switchScheme('dark'))

  section('A model of one\'s own: an own key is not paid from these budgets')
  await sleep(2500)
  check('the chat is on its own model, and there is no card', (await text('.kbmsl-trigger')) !== KYBERNOS_MODEL && !(await exists(ALERT)), await text('.kbmsl-trigger'))

  section('Free, almost nothing left of the welcome budget (mock-up screen 14)')
  check('the chat takes a Kybernos model from the picker', await pickModel(KYBERNOS_MODEL), await text('.kbmsl-trigger'))
  check('the card says what is left', await alertIs('low'), await text(ALERT))
  check('in dollars, with the offers and « Later »', (await text(ALERT)).includes('0,08 $') && JSON.stringify(await buttons(ALERT)) === JSON.stringify(['budget-plans:Voir les abonnements', 'budget-later:Plus tard']), await buttons(ALERT))
  await checkPlace('low')
  await checkLayout('low', ALERT)
  await checkContrast('low, dark', ALERT_TEXTS)
  await shot('m1-alert-low-fr')
  await press(kb('budget-plans'))
  check('« See plans » opens the offers in the app', (await onScreen('offers')) && (await offersReady()) === true)
  check('and closing them comes back to the card', (await closePage()) === true && (await exists(ALERT)))
  await press(kb('budget-later'))
  check('« Later » takes the card away', await gone(ALERT))
  const reads = fake.calls.filter((c) => c.path.endsWith('/billing/budgets')).length
  await reload()
  await pickModel(KYBERNOS_MODEL)
  await until(() => fake.calls.filter((c) => c.path.endsWith('/billing/budgets')).length > reads, 12000)
  await sleep(1200)
  check('and it stays away after the page is read again', fake.calls.filter((c) => c.path.endsWith('/billing/budgets')).length > reads && !(await exists(ALERT)))

  section('Free, the welcome budget is used up (screen 8)')
  billing.gift = '0.00'
  await again()
  check('the card says it', (await alertIs('over')) && (await text(ALERT)).includes('Ton budget offert est fini'), await text(ALERT))
  check('plans, budget from the smallest top-up, or an own key', JSON.stringify(await buttons(ALERT)) === JSON.stringify(['budget-plans:Voir les abonnements', 'budget-topup:Ajouter du budget (dès 10 €)', 'budget-key:Utiliser ma clé API (payée à part)']), await buttons(ALERT))
  await checkPlace('over')
  await checkLayout('over', ALERT)
  await checkContrast('over, dark', ALERT_TEXTS.concat([ALERT + ' .kbba-link']))
  await shot('s10-alert-over-fr')
  await press(kb('budget-topup'))
  check('« Add budget » opens the top-up', await onScreen('topup'))
  await closePage()
  await press(kb('budget-key'))
  const settings = await until(() => val(`Array.from(document.querySelectorAll('[role="dialog"]')).some((d) => d.getBoundingClientRect().width > 0 && /mod[eè]l|provider|fournisseur/i.test(d.innerText || ''))`), 8000)
  check('« Use my own key » opens the settings of the AI providers', settings === true)
  await shot('s10-own-key-settings-fr')
  for (let i = 0; i < 3 && (await val(`Array.from(document.querySelectorAll('[role="dialog"]')).some((d) => d.getBoundingClientRect().width > 0)`)) === true; i += 1) { await pressKey('Escape'); await settle() }
  billing.gift = null
  await again()
  check('never given any: said without « free »', (await until(async () => (await text(ALERT) || '').startsWith('Ton budget est fini'), 12000)) === true, await text(ALERT))
  billing.added = '5.00'
  await again()
  check('with an added budget, nothing to say', await gone(ALERT))

  section('A subscriber with budget left, and a model of their own')
  await subscriber('solo', 'month')
  await sleep(1500)
  check('nothing to say while the budget is there', !(await exists(ALERT)))
  billing.pots = { state: 'exhausted', spent: '13.00', back: inDays(14), helps: true }
  await again()
  check('the AI budget is used up (screen 23)', (await alertIs('out')) && (await attr(ALERT, 'data-tone')) === 'bad', await text(ALERT))
  const out = await text(ALERT)
  check('when it comes back, and what still works', /Il commence à revenir le \d/.test(out) && out.includes('Ton ordinateur en ligne et tes apps marchent encore.'), out)
  check('add budget first, or the next level', JSON.stringify(await buttons(ALERT)) === JSON.stringify(['budget-topup:Ajouter du budget (dès 10 €)', 'budget-plans:Passer en Pro']), await buttons(ALERT))
  await checkPlace('out')
  await checkLayout('out', ALERT)
  await checkContrast('out, dark', ALERT_TEXTS)
  await shot('g2-alert-out-fr')
  section('A pause after much use in a short time (screen 24)')
  billing.pots = { state: 'paused', spent: '6.00', back: new Date(Date.now() + 2 * 3600000).toISOString(), helps: true }
  await again()
  check('the pause says when it ends', (await alertIs('paused')) && /revient tout seul (à \d{1,2}[ :h]\d{2}|le )/.test(await text(ALERT)), await text(ALERT))
  check('budget, the next level, or an own key', JSON.stringify(await buttons(ALERT)) === JSON.stringify(['budget-topup:Ajouter du budget (dès 10 €)', 'budget-plans:Passer en Pro', 'budget-key:Utiliser ma clé API (payée à part)']), await buttons(ALERT))
  await checkLayout('paused', ALERT)
  await checkContrast('paused, dark', ALERT_TEXTS)
  await shot('g2b-alert-paused-fr')

  section('« Switch to Pro » from the card: the question is asked at once (screen 31)')
  const before = billing.changes.length
  await press(kb('budget-plans'))
  check('the offers open with the question', (await onScreen('offers')) && (await seen(ASK + '[data-rule="charged_now"]')))
  const asked = await text(ASK)
  check('the amount charged today on the saved card, then the new price, and the budgets', ['Passer en Pro', '12,50 €', '4242', '49 €', '28 $'].every((s) => asked.includes(s)), asked)
  check('the red button says the amount, keeping Plus is beside it', JSON.stringify(await buttons(ASK)) === JSON.stringify(['pay-ask-apply:Payer 12,50 € et passer en Pro', 'pay-ask-keep:Garder Plus']), await buttons(ASK))
  check('the focus is on « Keep », not on the payment', (await val(`document.activeElement && document.activeElement.getAttribute('data-kb')`)) === 'pay-ask-keep')
  await checkLayout('change, up', ASK)
  await checkContrast('change, dark', [ASK + ' h3', ASK + ' dt', ASK + ' dd', kb('pay-ask-apply'), kb('pay-ask-keep')])
  await shot('g4-change-up-fr')
  for (let i = 0; i < 8; i += 1) await pressKey('Tab')
  check('Tab stays in the question', (await val(`document.querySelector('${ASK}').contains(document.activeElement)`)) === true)
  await pressKey('Escape')
  check('Escape leaves the question, not the offers', (await gone(ASK)) && (await exists('.kbpay')))
  await press(kb('pay-choose-studio'))
  await seen(kb('pay-ask-apply'))
  await press(kb('pay-ask-keep'))
  check('« Keep Plus » closes it, nothing sent', (await gone(ASK)) && billing.changes.length === before)

  section('Refusals of a change, each in words, with one way out')
  const open = async () => { await press(kb('pay-choose-studio')); return seen(kb('pay-ask-apply')) }
  const refused = async (status, code, button, name) => {
    await open()
    billing.refuse['POST change'] = [status, code]
    await press(kb('pay-ask-apply'))
    await seen(kb('pay-ask-error'))
    await settle()
    const said = await text(kb('pay-ask-error'))
    const offered = await buttons(ASK)
    check(code + ': said, with « ' + (button === null ? 'close' : button) + ' »', typeof said === 'string' && said.length > 15 && (button === null ? offered.length === 1 : offered.some((b) => b.startsWith('pay-ask-' + button + ':'))) && offered.some((b) => b.startsWith('pay-ask-close:')), { said, offered })
    await checkLayout(code, ASK)
    await shot(name)
    delete billing.refuse['POST change']
    return said
  }
  await refused(409, 'payment_declined', 'card', 'change-declined-fr')
  const portals = openedByHost().length
  await press(kb('pay-ask-card'))
  await until(() => openedByHost().length > portals)
  const noted = await seen(kb('pay-note'))
  check('« Change card » opens the provider\'s page in the browser, and says so', openedByHost().length === portals + 1 && openedByHost()[portals].endsWith('/portal') && noted === true && !(await exists(ASK)), openedByHost())
  await refused(409, 'payment_authentication_required', 'card', 'change-bank-fr')
  await press(kb('pay-ask-close'))
  check('no answer from the provider: never « nothing happened »', /peut-être fait/.test(await refused(502, 'provider_error', 'look', 'change-unknown-fr')))
  await press(kb('pay-ask-look'))
  check('« See my subscription » opens it', (await seen('.kbmysub')) && (await gone('.kbpay')))
  await pressKey('Escape')
  await gone('.kbmysub')
  await openBySeam()
  await offersReady()
  await refused(409, 'change_in_progress', 'retry', 'change-busy-fr')
  await press(kb('pay-ask-retry'))
  check('« Try again » asks for the amount again', await seen(kb('pay-ask-apply')))
  billing.refuse['POST change'] = [409, 'price_changed']
  await press(kb('pay-ask-apply'))
  await seen(kb('pay-ask-again'))
  check('the price moved: worked out again and shown before anything else', (await exists(kb('pay-ask-apply'))) && (await text(kb('pay-ask-again'))).includes('recalculé'))
  await shot('change-recalculated-fr')
  delete billing.refuse['POST change']
  await press(kb('pay-ask-keep'))
  const websites = () => openedByHost().filter((u) => u.endsWith('/account#plan')).length
  const websitesBefore = websites()
  const teamSaid = await refused(403, 'managed_on_web', 'web', 'change-managed-on-web-fr')
  await until(() => websites() === websitesBefore + 1)
  check('a team’s plan: said as such, and the website opens', /équipe se gère sur le site/.test(teamSaid) && websites() === websitesBefore + 1, [teamSaid, openedByHost()])
  await press(kb('pay-ask-close'))
  billing.refuse['POST change/preview'] = [500, 'internal']
  await press(kb('pay-choose-studio'))
  await seen(kb('pay-ask-error'))
  check('the amount cannot be worked out: said, « Try again », nothing charged', (await exists(kb('pay-ask-retry'))) && !(await exists(kb('pay-ask-apply'))), await text(ASK))
  await shot('change-preview-failed-fr')
  delete billing.refuse['POST change/preview']
  await press(kb('pay-ask-retry'))
  check('and it works once the server answers', await seen(kb('pay-ask-apply')))
  billing.hang = true
  await press(kb('pay-ask-apply'))
  await seen(kb('pay-ask-error'))
  check('no answer after the button: look first, never pay twice', /peut-être fait/.test(await text(kb('pay-ask-error'))) && (await exists(kb('pay-ask-look'))) && !(await exists(kb('pay-ask-apply'))), await text(ASK))
  billing.hang = false
  await press(kb('pay-ask-close'))

  section('Paying the change')
  const count = billing.changes.length
  await open()
  await press(kb('pay-ask-apply'))
  check('done, said on its own screen', (await onScreen('done', 12000)) && (await text('.kbpay')).includes('C’est fait') && (await text('.kbpay')).includes('Pro'), await text('.kbpay'))
  const sent = changesSent() || {}
  check('one change was sent, with the moment and the amount that were shown', billing.changes.length === count + 1 && sent.component === 'studio' && sent.interval === 'month' && sent.max_charge === '12.50' && typeof sent.proration_date === 'number' && sent.confirm === undefined, sent)
  check('for the person\'s own space', fake.calls.some((c) => c.method === 'POST' && c.path === '/v1/workspaces/' + P.id + '/billing/change'))
  await shot('change-done-fr')
  await press(kb('pay-done'))
  check('back: the card is gone, the new budgets say all is well', (await gone('.kbpay')) && (await gone(ALERT)))

  section('Going down, to the year, and back to the month (screens 32 and 31)')
  await openBySeam()
  await offersReady()
  await press(kb('pay-choose-solo'))
  check('down: no refund said, staying is the red button', (await seen(ASK + '[data-rule="no_refund"]')) && JSON.stringify(await buttons(ASK)) === JSON.stringify(['pay-ask-keep:Garder Pro', 'pay-ask-apply:Passer en Plus']), await buttons(ASK))
  await checkLayout('change, down', ASK)
  await shot('g4-change-down-fr')
  await press(kb('pay-ask-keep'))
  await press(kb('pay-year'))
  await press(kb('pay-choose-studio'))
  check('the same level by the year: its own question and its price', (await seen(ASK + '[data-rule="charged_now"]')) && (await text(ASK)).includes('à l’année'), await text(ASK))
  await shot('g4-change-yearly-fr')
  await press(kb('pay-ask-apply'))
  await onScreen('done', 12000)
  check('the server was asked for the year', changesSent().interval === 'year' && changesSent().component === 'studio', changesSent())
  await press(kb('pay-done'))
  await gone('.kbpay')
  await openBySeam()
  await offersReady()
  await press(kb('pay-month'))
  await press(kb('pay-choose-studio'))
  check('back to the month: it cannot be scheduled, said, with « Stop » and « Keep »', (await seen(ASK + '[data-rule="at_renewal"]')) && (await buttons(ASK)).map((b) => b.split(':')[0]).join() === 'pay-ask-keep,pay-ask-stop', await buttons(ASK))
  await checkLayout('change at renewal', ASK)
  await shot('g4b-change-at-renewal-fr')
  await press(kb('pay-ask-stop'))
  check('« Stop » opens « My subscription » on its stop question', (await seen('.kbmysub')) && (await seen(kb('sub-ask'))) && (await gone('.kbpay')))
  await shot('g4b-stop-question-fr')
  await pressKey('Escape')
  await pressKey('Escape')
  await gone('.kbmysub')

  section('The account menu (screen 7)')
  await subscriber('solo', 'month', { state: 'ok', spent: '8.80', back: null, helps: false })
  await reload()
  await openMenu()
  const line = kb('menu-budget')
  check('a subscriber sees the AI budget left', (await seen(line)) && (await until(async () => (await text(line) || '').includes('4,20 $'), 8000)) === true, await text(line))
  const menu = await text('.kbfp-menu')
  check('« See plans » and « Light or dark », no « credit », no old usage line', menu.includes('Voir les abonnements') && menu.includes('Clair ou sombre') && !/cr[ée]dit/i.test(menu) && !(await exists(kb('menu-usage-limits'))), menu)
  check('the line fits on one row', (await val(`(() => { const e = document.querySelector('${line}'); return e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 48 })()`)) === true)
  await shot('s7-menu-subscriber-fr')
  await press(line)
  check('pressing it opens « My subscription »', await seen('.kbmysub'))
  await pressKey('Escape')
  await gone('.kbmysub')
  billing.unsubscribe()
  billing.gift = '0.32'
  billing.added = '0.00'
  await again()
  await reload()
  await openMenu()
  check('on Free: what is left of the welcome budget', (await seen(line)) && (await text(line)).includes('0,32 $'), await text(line))
  await shot('s7-menu-free-fr')
  billing.old = true
  await sleep(21000) // the host keeps an answer about the budgets for twenty seconds
  await reload()
  await openMenu()
  await sleep(1500)
  check('a server without budgets: the menu keeps its usage line, no card', !(await exists(line)) && (await exists(kb('menu-usage-limits'))) && !(await exists(ALERT)), await text('.kbfp-menu'))
  await pressKey('Escape')
  billing.old = false

  section('The side bar folded away')
  billing.gift = '0.00'
  await reload()
  await pickModel(KYBERNOS_MODEL)
  await again()
  check('(the card is there)', await alertIs('over'))
  await press('button[aria-label="Collapse sidebar"]')
  await sleep(600)
  await checkPlace('side bar folded')
  await shot('folded-alert-over-fr')
  await press(kb('budget-plans'))
  check('its buttons still open the offers', (await onScreen('offers')) === true)
  await closePage()
  await val(`(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => /(expand|open|show) (the )?(left )?sidebar/i.test(x.getAttribute('aria-label') || '') && x.getBoundingClientRect().width > 0); if (b) b.click() })()`)

  section('A narrow window (390 × 844)')
  await size(390, 844)
  await reload()
  await pickModel(KYBERNOS_MODEL)
  check('the card is there', await alertIs('over'), await text(ALERT))
  await checkPlace('narrow over', false)
  await checkLayout('narrow over', ALERT)
  await shot('narrow-s10-alert-over-fr')
  await press(kb('budget-topup'))
  check('its buttons work there too', await onScreen('topup'))
  await closePage()
  await subscriber('solo', 'month', { state: 'exhausted', spent: '13.00', back: inDays(14), helps: true })
  await alertIs('out')
  await checkLayout('narrow out', ALERT)
  await shot('narrow-g2-alert-out-fr')
  await press(kb('budget-plans'))
  check('the question fits a narrow window', await seen(ASK + '[data-rule="charged_now"]'))
  await checkLayout('narrow change', ASK)
  await shot('narrow-g4-change-up-fr')
  await closePage()

  section('Right to left (Arabic), and the light scheme')
  await size(1280, 713)
  await language('ar')
  await pickModel(KYBERNOS_MODEL)
  await alertIs('out')
  check('the card reads right to left', (await val(`getComputedStyle(document.querySelector('${ALERT}')).direction`)) === 'rtl' && (await val(`(() => { const b = document.querySelectorAll('${ALERT} .kbba-btn'); return b[0].getBoundingClientRect().left > b[1].getBoundingClientRect().left })()`)) === true)
  await checkPlace('right to left')
  await shot('rtl-g2-alert-out')
  await press(kb('budget-plans'))
  await seen(ASK)
  await seen(kb('pay-ask-apply'))
  await checkLayout('change, right to left', ASK)
  await shot('rtl-g4-change-up')
  await closePage()
  await openMenu()
  await seen(kb('menu-budget'))
  await shot('rtl-s7-menu')
  await pressKey('Escape')
  await language('kybernos')
  await scheme('light')
  check('(the light scheme is on)', await switchScheme('light'))
  await pickModel(KYBERNOS_MODEL)
  await alertIs('out')
  await checkContrast('out, light', ALERT_TEXTS)
  await shot('light-g2-alert-out-fr')
  await press(kb('budget-plans'))
  await seen(kb('pay-ask-apply'))
  await checkContrast('change, light', [ASK + ' h3', ASK + ' dt', ASK + ' dd', kb('pay-ask-apply'), kb('pay-ask-keep')])
  await shot('light-g4-change-up-fr')
  await closePage()
  billing.pots = { state: 'paused', spent: '6.00', back: inDays(2), helps: true }
  await again()
  await alertIs('paused')
  await checkContrast('paused, light', ALERT_TEXTS)
  await shot('light-g2b-alert-paused-fr')
  billing.unsubscribe()
  billing.gift = '0.08'
  await val(`localStorage.removeItem('kybernos-cloud.budgetLater')`)
  await reload()
  await pickModel(KYBERNOS_MODEL)
  await again()
  check('(the card of a budget running low is there again)', await alertIs('low'))
  await checkContrast('low, light', ALERT_TEXTS)
  await shot('light-m1-alert-low-fr')
  await scheme('dark')
  check('(and the dark one is back)', await switchScheme('dark'))
})
