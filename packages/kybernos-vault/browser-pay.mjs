// kybernos-vault — the PAYMENT FILL: a card typed into a checkout page of the dedicated Chrome without the model seeing or catching a digit (lot 5).
// It is the private fill of lot 4 (browser-fill.mjs) with the same properties, applied to a card form:
//   · the origin of every frame comes from the browser (`Page.getFrameTree`), never from the page's own claim;
//   · values are written from an ISOLATED world, with the page's scripts PAUSED in every frame, and no key / input / focus event fires;
//   · a document identity (`loaderId`) is taken when the request is prepared and checked again before anything is typed: another page, another document, another website = nothing typed;
//   · fill and submit are ONE step the model cannot observe; the form is sent natively (never a second POST on a reload);
//   · if the page did not leave, the fields are WIPED before its scripts run again.
//
//   inspectCheckout(pg)            -> { ok: true, top, card: { frameId, loaderId, origin, desc }, tally, textRead } | { ok: false, reason, message }
//                                     finds the ONE card form (number, expiry, optional holder and code, ONE submit control, POST, answered in the same window), says where each field lives
//                                     and reads the amounts of the shop's own page. It types nothing and returns no text of the page.
//   payFill(pg, prepared, { decide }) -> { ok: true, navigated, finalOrigin, documentChanged } | { ok: false, reason, message }
//                                     checks the page is the one that was prepared, pauses it, reads the amounts AGAIN (a new or repeated amount stops the payment), asks `decide` for the values
//                                     (the caller opens the sealed card there, and decides whether the payment may go at all), types and sends.
//
// A checkout that needs the page's own scripts to send the card (a card form inside a payment provider's frame that tokenises it, a button that calls fetch) cannot be filled while
// the scripts are paused: it is refused in words (`no_card_form`, `no_form`), as a login of that kind is. What is not seen: amounts inside a frame of another website, in an image, or in words.
import { evalIn, frames, isolatedWorld, PAGE_LIB, setPaused, sleep } from './browser-fill.mjs'
import { grown, keyOf, mentions, moneyIn, tally as tallyOf } from './vault-pay-amount.mjs'

const TEXT_CAP = 300_000
const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra })

/** The plain sentence of each refusal (the model reads it; the owner sees it in the journal). */
export const PAY_MESSAGES = Object.freeze({
  no_page: 'No page is open in the browser to pay on. Open the checkout page first, then prepare the payment again.',
  ambiguous_page: 'Several open pages have a card form. Pass the address of the checkout page as `url`.',
  no_card_form: 'This page has no card form the vault can fill without running the page\'s own scripts (the card may be inside a payment provider\'s frame, or sent by a script). Nothing was typed. Tell the owner: they can pay on this page themselves.',
  no_form: 'The card fields are not inside a <form> the vault can send. Nothing was typed.',
  several_card_forms: 'The page has several card forms. Nothing was typed.',
  ambiguous_fields: 'The card form has two fields for the same thing (two card numbers, two codes). Nothing was typed.',
  fields_in_several_forms: 'The card fields are split between several forms. Nothing was typed.',
  no_expiry_field: 'The card form has no expiry field the vault understands. Nothing was typed.',
  form_not_post: 'The card form would put the card in the address (it is not sent with POST). Nothing was typed.',
  form_target: 'The card form opens its answer in another window, which the vault cannot follow. Nothing was typed.',
  action_origin: 'The card form sends its data to an address that is not https. Nothing was typed.',
  submit_count: 'The card form must have exactly one submit button; this one has none or several. Nothing was typed.',
  submit_disabled: 'The page keeps its pay button disabled (it needs its own scripts to enable it). Nothing was typed.',
  insecure_page: 'The checkout page is not served over https. Nothing was typed.',
  text_unreadable: 'The text of the page could not be read, so its amounts cannot be checked. Nothing was typed.',
  amount_not_on_page: 'The amount you gave is not shown on the page. Read the page again and prepare the payment with the amount it shows.',
  amount_changed: 'The page now shows an amount that was not there when the owner looked (a surcharge, a conversion, a repeated total). Nothing was typed. Read the page and prepare a new payment.',
  page_changed: 'The page is not the one the payment was prepared for (it was reloaded or went elsewhere). Nothing was typed. Prepare the payment again.',
  origin_changed: 'The page changed website since the payment was prepared. Nothing was typed.',
  form_changed: 'The card form changed since the payment was prepared. Nothing was typed. Prepare the payment again.',
  cvv_needed: 'The page asks for the card\'s security code and none is available. Nothing was typed.',
  expiry_unfittable: 'The expiry fields of the page do not accept this card\'s expiry date. Nothing was typed.',
  card_expired: 'This card is past its expiry date.',
  error: 'The page could not be driven, so the payment may or may not have been sent. Check the shop\'s page before trying again.'
})
const refuse = (reason, extra) => fail(reason, PAY_MESSAGES[reason] ?? PAY_MESSAGES.error, extra)

// ── what runs inside the page, in our isolated world ──────────────────────────────────────────────────────────────────────────────────────
// `locateCard()` finds the card form and describes it WITHOUT any value: the description is what the request is bound to, and what is compared again just before typing.
const CARD_LIB = String.raw`
${PAGE_LIB}
const roleOf = (el) => {
  const ac = (attr(el, 'autocomplete') || '').toLowerCase();
  if (/(^|\s)cc-number(\s|$)/.test(ac)) return 'number';
  if (/(^|\s)cc-exp-month(\s|$)/.test(ac)) return 'expMonth';
  if (/(^|\s)cc-exp-year(\s|$)/.test(ac)) return 'expYear';
  if (/(^|\s)cc-exp(\s|$)/.test(ac)) return 'expiry';
  if (/(^|\s)cc-csc(\s|$)/.test(ac)) return 'cvv';
  if (/(^|\s)cc-name(\s|$)/.test(ac)) return 'holder';
  const k = ((attr(el, 'name') || '') + ' ' + (attr(el, 'id') || '')).toLowerCase();
  if (/cvv|cvc|csc|security.?code|(^|[^a-z])cid([^a-z]|$)/.test(k)) return 'cvv';
  if (/exp.*month|month.*exp|ccmonth|cc.?mm([^a-z]|$)/.test(k)) return 'expMonth';
  if (/exp.*year|year.*exp|ccyear|cc.?yy/.test(k)) return 'expYear';
  if (/expir|exp.?date|cc.?exp|(^|[^a-z])exp([^a-z]|$)/.test(k)) return 'expiry';
  if (/card.?(holder|name)|name.?on.?card|cc.?name/.test(k)) return 'holder';
  if (/card.?(number|num|no)([^a-z]|$)|ccnum|cc.?number|(^|[^a-z])pan([^a-z]|$)|^card([^a-z]|$)/.test(k)) return 'number';
  return null;
};
const kindOk = (el) => el.tagName === 'SELECT' || /^(text|tel|number|password|month|)$/i.test(attr(el, 'type') || '');
const locateCard = () => {
  const found = [];
  for (const el of deepAll(document, 'input, select')) { if (!visible(el) || !kindOk(el)) continue; const role = roleOf(el); if (role !== null) found.push({ el, role }) }
  if (!found.some((f) => f.role === 'number')) return { kind: 'none' };
  const seen = new Set();
  for (const f of found) { if (seen.has(f.role)) return { kind: 'problem', why: 'ambiguous_fields' }; seen.add(f.role) }
  const number = found.find((f) => f.role === 'number').el;
  const form = number.form;
  if (!form) return { kind: 'problem', why: 'no_form' };
  if (found.some((f) => f.el.form !== form)) return { kind: 'problem', why: 'fields_in_several_forms' };
  if (!seen.has('expiry') && !(seen.has('expMonth') && seen.has('expYear'))) return { kind: 'problem', why: 'no_expiry_field' };
  if ((attr(form, 'method') || 'get').toLowerCase() !== 'post') return { kind: 'problem', why: 'form_not_post' };
  const t = (attr(form, 'target') || '_self').toLowerCase();
  if (t !== '_self' && t !== '') return { kind: 'problem', why: 'form_target' };
  let action; try { action = new URL(attr(form, 'action') || location.href, document.baseURI) } catch (e) { return { kind: 'problem', why: 'action_origin' } }
  if (action.protocol !== 'https:' && !(globalThis.__kbAllowInsecure === true)) return { kind: 'problem', why: 'action_origin' };
  const subs = Array.from(form.querySelectorAll('button[type=submit], input[type=submit], button:not([type])')).filter((s) => s.getClientRects().length > 0);
  if (subs.length !== 1) return { kind: 'problem', why: 'submit_count' };
  const sub = subs[0];
  const label = (sub.tagName === 'INPUT' ? sub.value : sub.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const desc = {
    origin: location.origin, action: action.origin, method: 'post',
    fields: found.map((f) => ({ role: f.role, tag: f.el.tagName.toLowerCase(), type: attr(f.el, 'type') || '', name: attr(f.el, 'name') || attr(f.el, 'id') || '', maxlen: f.el.maxLength > 0 ? f.el.maxLength : 0 })),
    submit: { label }
  };
  return { kind: 'card', form, sub, found, desc };
};
`

const LOCATE = (allowInsecure) => `(() => { globalThis.__kbAllowInsecure = ${allowInsecure === true}; ${CARD_LIB}
  const r = locateCard();
  return r.kind === 'card' ? { kind: 'card', desc: r.desc } : r;
})()`

const TEXT_OF = `(() => { const b = document.body; return b ? String(b.innerText || '').slice(0, ${TEXT_CAP}) : '' })()`

// One turn, scripts paused: the form is found again and must be exactly the one that was prepared, the values are set (no event fires), the form is sent natively.
const WRITE = (expected, v, allowInsecure) => `(() => { globalThis.__kbAllowInsecure = ${allowInsecure === true}; ${CARD_LIB}
  const v = ${JSON.stringify(v)};
  const r = locateCard();
  if (r.kind !== 'card') return { ok: false, why: 'form_changed' };
  if (JSON.stringify(r.desc) !== ${JSON.stringify(JSON.stringify(expected))}) return { ok: false, why: 'form_changed' };
  if (r.sub.disabled) return { ok: false, why: 'submit_disabled' };
  const plan = [];
  for (const f of r.found) {
    const el = f.el; const max = el.maxLength > 0 ? el.maxLength : 0; const ph = (attr(el, 'placeholder') || '').toUpperCase();
    let value;
    if (f.role === 'number') value = v.number;
    else if (f.role === 'holder') value = v.holder;
    else if (f.role === 'cvv') { if (v.cvv === undefined) return { ok: false, why: 'cvv_needed' }; value = v.cvv }
    else if (f.role === 'expiry') {
      if ((attr(el, 'type') || '') === 'month') value = v.yyyy + '-' + v.mm;
      else if (max === 4) value = v.mm + v.yy; else if (max === 6) value = v.mm + v.yyyy; else if (max === 7) value = v.mm + '/' + v.yyyy;
      else if (/YYYY/.test(ph)) value = v.mm + '/' + v.yyyy; else value = v.mm + '/' + v.yy;
    }
    else if (f.role === 'expMonth') value = v.mm;
    else if (f.role === 'expYear') value = (max === 2 || /(^|[^Y])YY([^Y]|$)/.test(ph)) ? v.yy : v.yyyy;
    if (el.tagName === 'SELECT') {
      const cands = f.role === 'expMonth' ? [v.mm, String(Number(v.mm))] : f.role === 'expYear' ? [v.yyyy, v.yy] : [value];
      const opt = Array.from(el.options).find((o) => cands.includes(o.value.trim()) || cands.includes(o.text.trim()));
      if (!opt) return { ok: false, why: 'expiry_unfittable' };
      plan.push([el, opt.value]);
    } else plan.push([el, value]);
  }
  for (const [el, value] of plan) el.value = value;
  HTMLFormElement.prototype.requestSubmit.call(r.form, r.sub);
  return { ok: true };
})()`

const CLEAR = `(() => { for (const el of document.querySelectorAll('input')) { const t = (el.getAttribute('type') || '').toLowerCase(); if (el.form && /^(text|tel|number|password|month|)$/.test(t) && el.value !== '' && /card|cc|cvv|cvc|csc|exp|number|name|num/i.test((el.getAttribute('name') || '') + ' ' + (el.id || '') + ' ' + (el.getAttribute('autocomplete') || ''))) el.value = ''; } return true })()`

// ── what the caller asks about ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The amounts the shop's own page shows: every frame of the top page's origin, text only. `null` when the top page's text could not be read. */
export async function readAmounts (pg, all, top) {
  let topText = null
  const list = []
  for (const f of all) {
    if (f.origin !== top.origin) continue
    let text
    try { text = await evalIn(pg, f, await isolatedWorld(pg, f), TEXT_OF) } catch (e) { text = null }
    if (f.id === top.id) topText = text
    if (typeof text === 'string') list.push(...moneyIn(text))
  }
  if (typeof topText !== 'string' || topText.trim() === '') return null
  return tallyOf(list)
}

/** See the header. `allowInsecure`: tests only (a local fixture is served over http). */
export async function inspectCheckout (pg, { allowInsecure = false } = {}) {
  let all
  try { all = await frames(pg) } catch (e) { return refuse('error') }
  const top = all.find((f) => f.parentId === null) ?? all[0]
  if (top === undefined) return refuse('no_page')
  if (!allowInsecure && !/^https:\/\//.test(top.origin ?? '')) return refuse('insecure_page')
  const hits = []
  const problems = []
  for (const f of all) {
    let contextId
    try { contextId = await isolatedWorld(pg, f) } catch (e) { continue }
    let r
    try { r = await evalIn(pg, f, contextId, LOCATE(allowInsecure)) } catch (e) { continue }
    if (r.kind === 'card') hits.push({ f, desc: r.desc })
    else if (r.kind === 'problem') problems.push(r.why)
  }
  if (hits.length === 0) return refuse(problems[0] ?? 'no_card_form')
  if (hits.length > 1) return refuse('several_card_forms')
  const t = await readAmounts(pg, all, top)
  if (t === null) return refuse('text_unreadable')
  const { f, desc } = hits[0]
  if (f.origin !== desc.origin) return refuse('origin_changed')
  return {
    ok: true,
    top: { id: top.id, url: top.url, origin: top.origin, loaderId: top.loaderId },
    card: { frameId: f.id, loaderId: f.loaderId, origin: f.origin, desc },
    tally: t
  }
}

const parts = (expiry) => {
  const m = /^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/.exec(String(expiry))
  if (m === null) return null
  const yyyy = m[2].length === 2 ? '20' + m[2] : m[2]
  return { mm: m[1], yy: yyyy.slice(2), yyyy }
}
/** Past its last day? (`08/29` is good until the end of August 2029.) */
export function expired (expiry, now = new Date()) {
  const p = parts(expiry)
  if (p === null) return true
  const y = Number(p.yyyy)
  const mo = Number(p.mm)
  return y < now.getUTCFullYear() || (y === now.getUTCFullYear() && mo < now.getUTCMonth() + 1)
}

/**
 * Type the card and send the form. `prepared`: what `inspectCheckout` saw plus `{ amount }` (the amount the request is bound to) and `tally`.
 * `decide({ tally })` runs once the page is paused and its amounts re-read and checked: it opens the sealed card, decides whether the payment may go, and returns
 * `{ ok: true, values: { number, expiry, holder, cvv? } }` or a refusal `{ ok: false, reason, message }`.
 */
export async function payFill (pg, prepared, { decide, allowInsecure = false, navWaitMs = 10_000 } = {}) {
  let before
  try { before = await frames(pg) } catch (e) { return refuse('error') }
  const idBefore = new Map(before.map((f) => [f.id, f.loaderId]))
  const top = before.find((f) => f.parentId === null) ?? before[0]
  const cardFrame = before.find((f) => f.id === prepared.card.frameId)
  if (top === undefined || cardFrame === undefined) return refuse('page_changed')
  if (top.origin !== prepared.top.origin || cardFrame.origin !== prepared.card.origin) return refuse('origin_changed')
  if (top.id !== prepared.top.id || top.loaderId !== prepared.top.loaderId || top.url !== prepared.top.url || cardFrame.loaderId !== prepared.card.loaderId) return refuse('page_changed')

  await setPaused(pg, true)
  let contextId = null
  try {
    // The page cannot change from here on: its scripts are stopped. Amounts again, then the card.
    const now = await readAmounts(pg, before, top)
    if (now === null) return refuse('text_unreadable')
    if (!mentions(now, prepared.amount)) return refuse('amount_changed')
    if (grown(prepared.tally, now).length > 0) return refuse('amount_changed')
    const decided = await decide({ tally: now })
    if (decided.ok !== true) return decided
    const p = parts(decided.values.expiry)
    if (p === null || expired(decided.values.expiry)) return refuse('card_expired')
    contextId = await isolatedWorld(pg, cardFrame)
    let wrote
    try {
      wrote = await evalIn(pg, cardFrame, contextId, WRITE(prepared.card.desc, {
        number: decided.values.number, holder: decided.values.holder, cvv: decided.values.cvv, mm: p.mm, yy: p.yy, yyyy: p.yyyy
      }, allowInsecure))
    } catch (e) { await wipe(pg, cardFrame, contextId); return refuse('page_changed') }
    decided.values = null
    if (!wrote.ok) { await wipe(pg, cardFrame, contextId); return refuse(wrote.why) }
    const until = Date.now() + navWaitMs
    let changed = false
    while (!changed && Date.now() < until) {
      await sleep(100)
      const cur = (await frames(pg).catch(() => [])).find((x) => x.id === cardFrame.id)
      changed = cur !== undefined && cur.loaderId !== cardFrame.loaderId
    }
    if (!changed) await wipe(pg, cardFrame, contextId)
    const after = await frames(pg).catch(() => [])
    const topAfter = after.find((x) => x.parentId === null) ?? after[0]
    return { ok: true, navigated: changed, finalOrigin: topAfter?.origin ?? null, documentChanged: after.some((x) => idBefore.has(x.id) && idBefore.get(x.id) !== x.loaderId) }
  } catch (e) {
    if (contextId !== null) await wipe(pg, cardFrame, contextId)
    return refuse('error')
  } finally {
    await setPaused(pg, false).catch(() => {})
  }
}

async function wipe (pg, f, contextId) { try { await evalIn(pg, f, contextId, CLEAR) } catch (e) { /* the document is gone: so is the value */ } }

export { keyOf }
