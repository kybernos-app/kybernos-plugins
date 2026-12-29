// kybernos-vault — Hands operations for PAYMENTS (lot 5). The card, the browser and the one-use ledger belong to Hands; the host and the model only receive verdicts.
//
// A payment is two steps and a state that lives HERE, in memory (a Hands restart forgets every request: a payment never survives one, and the ledger turns what was `running` into `uncertain`):
//
//   payPrepare  { cardId, amount: { value, currency }, url?, chat?, task? }
//                 -> { requestId, expiresAt, card: { id, name, brand, last4 }, shop: { origin, url }, fields: [{ role, origin }], formAction, submit: { label }, amount, mode: { auto, reason }, needsCvv, foreign }
//               reads the checkout page the model has open (browser-pay.mjs): ONE card form, the real origin of every field, the one submit control, the amounts the page shows. Binds ONE request to the
//               card and its version, the shop, the exact page and its document, the form and the amount. A new request for the same chat replaces the older ones. Types nothing.
//   payState    { requestId } -> { state, mode, expiresAt }       state: prepared | approved | running | done | cancelled | replaced | expired | refused | unknown
//   payPending  { chat? }     -> [ summary of each request that waits for the OWNER ]    what the payment panel shows; never a value, never a code
//   payApprove  { requestId, cvv? } -> { approved: true }       the owner's yes (the route of the panel is the only caller). `cvv` is the code the owner typed when none is saved: it is kept in memory
//               until the payment is made or the request dies, and it is in no answer, no log, no ledger line.
//   payCancel   { requestId? | chat?, reason? } -> { cancelled: n }
//   payExecute  { requestId, task? } -> { navigated, finalOrigin, documentChanged, how: 'auto' | 'approved', amount }
//               refuses (nothing typed) when the request is expired, replaced, cancelled, used, when the card changed since, when the page is not the prepared one, when a new or repeated amount appears,
//               when the text cannot be read; goes without the owner's yes ONLY when `decideMode` says so from the SEALED card (auto, a saved code, an amount at most the limit in the card's own
//               currency, the largest amount of the page, a form on the shop's own site); otherwise it needs the owner's approval. The use is claimed in the ledger first (`running -> submitted`
//               or `not_entered`, or `uncertain`, never replayed); `submitted` means SENT, not paid.
import { randomBytes } from 'node:crypto'
import { openPage } from './browser-fill.mjs'
import { expired, inspectCheckout, PAY_MESSAGES, payFill } from './browser-pay.mjs'
import { decideMode, isLargest, mentions, MAX_AMOUNT, showAmount } from './vault-pay-amount.mjs'
import { UseError } from './vault-uses.mjs'
import { allows, callerLabel, callerOf, isOwnChat } from './vault-access.mjs'

export const PAY_OPS = ['payPrepare', 'payState', 'payPending', 'payApprove', 'payCancel', 'payExecute']
/** The operations that wait for a page: served beside the others (hands-server.mjs). */
export const PAY_LONG_OPS = ['payPrepare', 'payExecute']

const TTL_MS = 15 * 60_000
const KEEP_MS = 60 * 60_000
const MAX_REQUESTS = 100
const fail = (code, message) => Object.assign(new Error(message), { code })
const refusal = (code) => fail(code, PAY_MESSAGES[code] ?? REQUEST_MESSAGES[code] ?? code)
const notEntered = (code) => new UseError(PAY_MESSAGES[code] ?? REQUEST_MESSAGES[code] ?? code, code, true)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

/** What the model reads when a request is no longer usable. */
const REQUEST_MESSAGES = Object.freeze({
  unknown_request: 'This payment request does not exist (it expired, or the vault helper restarted). Nothing was typed. Prepare the payment again.',
  expired: 'This payment request expired. Nothing was typed. Prepare the payment again.',
  replaced: 'A newer payment request replaced this one. Nothing was typed.',
  cancelled: 'This payment request was cancelled. Nothing was typed.',
  already_used: 'This payment request was already used. Nothing was typed again. Look at the shop\'s page and the owner\'s orders before preparing another.',
  card_changed: 'The card was changed after the payment was prepared. Nothing was typed. Prepare the payment again.',
  card_unusable: 'This card cannot be opened with the current key.',
  not_a_card: 'Only a card can pay. Call vault_list to see the entries.',
  approval_needed: 'This payment needs the owner\'s approval, which was not given. Nothing was typed.',
  not_approved: 'This payment needs the owner\'s approval, which was not given. Nothing was typed.',
  bad_amount: 'The amount must be a number above 0 and a three-letter currency such as EUR.',
  bad_cvv: 'The security code is 3 or 4 digits.',
  cvv_required: 'This payment needs the security code: type it in the panel.',
  no_browser: 'The dedicated browser is not running, so there is no page to pay on.'
})

export function makePayOps (ctx) {
  const opts = isObj(ctx.browser) && isObj(ctx.browser.pay) ? ctx.browser.pay : {}
  const allowInsecure = opts.allowInsecure === true
  const now = () => ctx.now()
  const requests = new Map()

  const internals = () => (isObj(ctx.browserInternals) ? ctx.browserInternals : null)
  const prune = () => {
    for (const [id, r] of requests) if (now() - r.at > KEEP_MS) requests.delete(id)
    while (requests.size > MAX_REQUESTS) requests.delete(requests.keys().next().value)
  }
  /** The state of a request, with the clock applied: a request nobody used in time is `expired`. */
  const stateOf = (r) => {
    if ((r.state === 'prepared' || r.state === 'approved') && now() >= r.expiresAt) { r.state = 'expired'; r.typedCvv = null }
    return r.state
  }
  const end = (r, state) => { r.state = state; r.typedCvv = null }
  const need = (id) => {
    const r = typeof id === 'string' ? requests.get(id) : undefined
    if (r === undefined) throw refusal('unknown_request')
    return r
  }
  const settingOf = (row) => ({ payMode: row.payMode === 'auto' ? 'auto' : 'ask', hasCvv: row.hasCvv === true, autoLimit: row.payMode === 'auto' ? row.autoLimit : undefined, currency: typeof row.currency === 'string' ? row.currency : undefined })
  const sameSetting = (a, b) => a.payMode === b.payMode && a.hasCvv === b.hasCvv && a.autoLimit === b.autoLimit && a.currency === b.currency
  const dead = { cancelled: 'cancelled', replaced: 'replaced', expired: 'expired', done: 'already_used', running: 'already_used', refused: 'already_used' }

  /** The card as the vault lists it NOW, and its version; a card that changed since the request ends it. */
  async function cardNow (r) {
    const vault = await ctx.vault()
    const row = vault.list().find((x) => x.id === r.cardId)
    if (row === undefined || row.kind !== 'card' || row.status !== 'ok') { end(r, 'cancelled'); throw refusal('card_changed') }
    if (vault.version(r.cardId) !== r.cardVersion || !sameSetting(settingOf(row), r.setting)) { end(r, 'cancelled'); throw refusal('card_changed') }
    return { vault, row }
  }

  const summaryOf = (r) => ({
    requestId: r.id, chat: r.chat, task: r.task, state: stateOf(r), expiresAt: r.expiresAt,
    card: { id: r.cardId, name: r.cardName, brand: r.cardBrand, last4: r.last4 },
    shop: { origin: r.shop.origin, url: clip(r.shop.url, 300) },
    fields: r.fields, formAction: r.formAction, submit: { label: r.submitLabel },
    amount: r.amount, mode: r.mode, needsCvv: r.needsCvv, foreign: r.foreign
  })

  /** The page the request is about: the one `url` names, else the only open page with a card form. */
  async function chooseCheckout (cdp, url) {
    const { targetInfos } = await cdp.send('Target.getTargets')
    let pages = targetInfos.filter((t) => t.type === 'page' && t.url !== 'about:blank' && t.url !== '' && internals()?.relay?.()?.isHidden?.(t) !== true)
    if (typeof url === 'string' && url !== '') {
      const exact = pages.filter((t) => t.url.split('#')[0] === url.split('#')[0])
      if (exact.length > 0) pages = [exact[exact.length - 1]]
    }
    if (pages.length === 0) throw refusal('no_page')
    const found = []
    let firstProblem = null
    for (const t of pages.slice(-6)) {
      let pg
      try {
        pg = await openPage(cdp, t.targetId)
        const r = await inspectCheckout(pg, { allowInsecure })
        if (r.ok === true) found.push({ targetId: t.targetId, ...r })
        else if (firstProblem === null) firstProblem = r.reason
      } catch (e) { if (firstProblem === null) firstProblem = 'error' } finally { if (pg !== undefined) await pg.detach().catch(() => {}) }
    }
    if (found.length === 1) return found[0]
    if (found.length > 1) throw refusal('ambiguous_page')
    throw refusal(firstProblem ?? 'no_card_form')
  }

  return {
    async payPrepare (params = {}) {
      if (params.caller?.via === 'automation') throw fail('held', 'Automations cannot prepare payments.')
      const a = params.amount
      if (!isObj(a) || !(typeof a.value === 'number' && a.value > 0 && a.value <= MAX_AMOUNT) || typeof a.currency !== 'string' || !/^[A-Z]{3}$/.test(a.currency)) throw refusal('bad_amount')
      if (typeof params.cardId !== 'string' || params.cardId === '') throw fail('bad_request', 'A card id is needed.')
      if (params.task !== undefined && (typeof params.task !== 'string' || params.task.length > 200)) throw fail('bad_request', 'The task must be text of at most 200 characters.')
      if (params.chat !== undefined && (typeof params.chat !== 'string' || params.chat.length > 200)) throw fail('bad_request', 'The chat must be text of at most 200 characters.')
      const amount = { value: Math.round(a.value * 100) / 100, currency: a.currency }
      const vault = await ctx.vault()
      const row = vault.list().find((x) => x.id === params.cardId)
      if (row === undefined) throw fail('no_entry', 'No such entry. Call vault_list to see the cards.')
      if (row.kind !== 'card') throw refusal('not_a_card')
      if (row.status !== 'ok') throw refusal('card_unusable')
      const caller = callerOf(params.caller)
      const who = allows(row, caller)
      if (who.ok !== true) throw fail(who.code, who.reason.en)
      if (typeof row.expiry === 'string' && expired(row.expiry)) throw refusal('card_expired')
      const internal = internals()
      const cdp = internal?.cdp() ?? null
      if (cdp === null) throw refusal('no_browser')
      const found = await chooseCheckout(cdp, params.url)
      if (!mentions(found.tally, amount)) throw refusal('amount_not_on_page')

      const setting = settingOf(row)
      const fields = found.card.desc.fields.map((f) => ({ role: f.role, origin: found.card.origin }))
      const foreign = found.card.origin !== found.top.origin || found.card.desc.action !== found.top.origin
      const decided = decideMode({ card: setting, amount, largest: isLargest(found.tally, amount), sameOrigin: !foreign })
      // Chat tools force a panel independently of the card's saved preference.
      const forceAsk = params.forceAsk === true || !isOwnChat(caller)
      const mode = forceAsk && decided.auto ? { ...decided, auto: false, reason: isOwnChat(caller) ? 'chat_approval' : 'not_own_chat' } : decided
      const cvvField = fields.some((f) => f.role === 'cvv')
      const chat = typeof params.chat === 'string' ? params.chat : ''
      for (const r of requests.values()) if (r.chat === chat && (stateOf(r) === 'prepared' || r.state === 'approved')) end(r, 'replaced')
      prune()
      const id = 'pay-' + randomBytes(12).toString('hex')
      const r = {
        id, chat, task: typeof params.task === 'string' ? params.task : null, by: callerLabel(caller), forceAsk, at: now(), expiresAt: now() + TTL_MS, state: 'prepared',
        cardId: row.id, cardName: clip(row.name, 80), cardBrand: row.brand ?? null, last4: row.last4 ?? null, cardVersion: vault.version(row.id), setting,
        shop: { origin: found.top.origin, url: found.top.url }, targetId: found.targetId, top: found.top, card: found.card, tally: found.tally, amount, mode,
        fields, formAction: found.card.desc.action, submitLabel: found.card.desc.submit.label, cvvField, needsCvv: cvvField && !setting.hasCvv, foreign, sameOrigin: !foreign, typedCvv: null
      }
      // Record preparation separately from submission. No request handle, checkout path or payment data.
      vault.record('pay_prepared', { item: row, origin: r.shop.origin, by: r.by ?? undefined })
      requests.set(id, r)
      return summaryOf(r)
    },

    async payState ({ requestId } = {}) {
      const r = requests.get(requestId)
      if (r === undefined) return { state: 'unknown' }
      return { state: stateOf(r), mode: r.mode, expiresAt: r.expiresAt, needsCvv: r.needsCvv, ...(r.why !== undefined ? { why: r.why } : {}) }
    },

    async payPending ({ chat } = {}) {
      return [...requests.values()]
        .filter((r) => stateOf(r) === 'prepared' && r.mode.auto !== true && (typeof chat !== 'string' || chat === '' || r.chat === chat || r.chat === ''))
        .sort((x, y) => x.at - y.at)
        .map(summaryOf)
    },

    async payApprove ({ requestId, cvv } = {}) {
      const r = need(requestId)
      const s = stateOf(r)
      if (s !== 'prepared') throw refusal(dead[s] ?? 'not_approved')
      await cardNow(r)
      if (stateOf(r) !== 'prepared') throw refusal(dead[r.state] ?? 'not_approved')
      if (r.needsCvv) {
        if (typeof cvv !== 'string' || !/^\d{3,4}$/.test(cvv)) throw refusal(typeof cvv === 'string' && cvv !== '' ? 'bad_cvv' : 'cvv_required')
        r.typedCvv = cvv
      }
      r.state = 'approved'
      r.approvedAt = now()
      return { approved: true }
    },

    async payCancel ({ requestId, chat, reason } = {}) {
      let n = 0
      for (const r of requests.values()) {
        if (typeof requestId === 'string' ? r.id !== requestId : (typeof chat !== 'string' || r.chat !== chat)) continue
        const s = stateOf(r)
        if (s === 'prepared' || s === 'approved') { end(r, 'cancelled'); r.why = clip(reason, 40); n += 1 }
      }
      return { cancelled: n }
    },

    async payExecute ({ requestId, task, caller } = {}) {
      if (caller?.via === 'automation') throw fail('held', 'Automations cannot pay.')
      const r = need(requestId)
      const vault = await ctx.vault()
      const uses = await ctx.uses()
      const s = stateOf(r)
      const label = typeof task === 'string' ? task.slice(0, 200) : r.task
      const refused = (code) => { try { vault.record('pay_refused', { item: vault.list().find((x) => x.id === r.cardId), origin: r.shop.origin, task: label, reason: code }) } catch (e) { /* a journal line is never worth a payment */ } }
      try {
        if (s !== 'prepared' && s !== 'approved') throw refusal(dead[s] ?? 'not_approved')
        const { row } = await cardNow(r)
        if (stateOf(r) !== s) throw refusal(dead[r.state] ?? 'not_approved')
        // Without the owner's yes the payment may only go when the card's own settings say so; the sealed card decides again below.
        const early = decideMode({ card: settingOf(row), amount: r.amount, largest: true, sameOrigin: r.sameOrigin })
        if (r.state !== 'approved' && (!early.auto || r.forceAsk === true)) throw refusal('approval_needed')
      } catch (e) { if (e.code !== 'already_used') refused(e.code); throw e }

      const internal = internals()
      const cdp = internal?.cdp() ?? null
      if (cdp === null) { refused('no_browser'); throw refusal('no_browser') }
      const approved = r.state === 'approved'
      let how = approved ? 'approved' : 'auto'
      r.state = 'running'
      try {
        return await uses.run({ id: r.id, kind: 'payment', origin: r.shop.origin, itemId: r.cardId, task: label, payment: { amount: r.amount.value, currency: r.amount.currency } }, async () => {
          const relay = internal.relay()
          let pg
          let held = false
          let result
          try {
            const live = (await cdp.send('Target.getTargets')).targetInfos.some((t) => t.type === 'page' && t.targetId === r.targetId)
            if (!live) throw notEntered('page_changed')
            pg = await openPage(cdp, r.targetId)
            if (relay !== null && relay !== undefined) { await relay.hold(120_000); held = true }
            result = await payFill(pg, { top: r.top, card: r.card, tally: r.tally, amount: r.amount }, {
              allowInsecure,
              decide: ({ tally }) => vault.withSecret(r.cardId, { purpose: 'card', task: label }, (secret) => {
                if (now() >= r.expiresAt) return { ok: false, reason: 'expired', message: REQUEST_MESSAGES.expired }
                if (vault.version(r.cardId) !== r.cardVersion) return { ok: false, reason: 'card_changed', message: REQUEST_MESSAGES.card_changed }
                const card = { payMode: secret.payMode === 'auto' ? 'auto' : 'ask', hasCvv: typeof secret.cvv === 'string', autoLimit: secret.autoLimit, currency: secret.currency }
                const d = decideMode({ card, amount: r.amount, largest: isLargest(tally, r.amount), sameOrigin: r.sameOrigin })
                if (!approved && (!d.auto || r.forceAsk === true)) return { ok: false, reason: 'approval_needed', message: REQUEST_MESSAGES.approval_needed }
                how = approved ? 'approved' : 'auto'
                const cvv = typeof secret.cvv === 'string' ? secret.cvv : (r.typedCvv ?? undefined)
                if (r.cvvField && cvv === undefined) return { ok: false, reason: 'cvv_needed', message: PAY_MESSAGES.cvv_needed }
                return { ok: true, values: { number: secret.number, expiry: secret.expiry, holder: secret.holder, cvv } }
              })
            })
          } finally {
            r.typedCvv = null
            if (held) relay.release()
            if (pg !== undefined) await pg.detach().catch(() => {})
          }
          if (result.ok !== true) {
            if (result.reason === 'error') throw new Error(result.message) // it may have been sent: uncertain, never replayed
            throw new UseError(result.message, result.reason, true)
          }
          const row = vault.list().find((x) => x.id === r.cardId)
          vault.record('pay', { item: row, origin: r.shop.origin, task: label, by: r.by ?? undefined, reason: how + ' · ' + showAmount(r.amount) + (result.navigated ? ' · sent' : ' · stayed') })
          r.state = 'done'
          return {
            navigated: result.navigated, finalOrigin: result.finalOrigin, documentChanged: result.documentChanged, how, amount: r.amount,
            note: result.navigated
              ? 'The card form was sent and the browser followed it. That is NOT proof that the payment went through: read the shop\'s page and tell the owner what it says.'
              : 'The page stayed where it was (the shop refused, asked for another step such as a bank check, or stopped the form). Nothing is left typed. Read the page before doing anything else.'
          }
        })
      } catch (e) {
        r.state = 'refused' // the ledger holds its id: this request is never used again, the next attempt is a new request
        if (e instanceof UseError && e.code !== 'uncertain') refused(e.code)
        throw e
      } finally { r.typedCvv = null }
    }
  }
}
