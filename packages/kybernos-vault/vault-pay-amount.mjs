// kybernos-vault — the amounts of a checkout page and the rule that says whether a payment may go without the owner's approval. Pure: no I/O, no page, no secret.
//
//   moneyIn(text)                     every amount the text shows, with its currency: [{ value, currency }]
//   tally(list)                       a Map « EUR:49.90 » -> how many times it is shown
//   grown(before, after)              the amounts that are NEW or SHOWN MORE OFTEN in `after` (a surcharge, a conversion, a repeated total): the payment must not go
//   mentions(tally, amount)           is that amount on the page at all
//   isLargest(tally, amount)          no larger amount of that currency is on the page, and no amount of another currency
//   decideMode({ card, amount, ... }) { auto, reason }: auto only when the card says `auto`, a code is saved, the amount is read, in the card's own currency, at most the limit
//
// This is the part of docs/dev/vault-and-payments-target.md §8 that a test can prove without a browser. What it does NOT see: amounts inside a payment frame of another site, in an image,
// or written out in words. The panel and docs/vault.md say so.

export const MAX_AMOUNT = 10_000_000

const CODES = new Set(['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'TRY', 'BRL', 'MXN', 'INR', 'CNY', 'NZD', 'ZAR', 'AED', 'SGD', 'HKD', 'ILS', 'KRW', 'MAD', 'TND', 'DZD'])
const SYMBOLS = { '€': 'EUR', $: 'USD', '£': 'GBP', '¥': 'JPY' }
const NUM = String.raw`(\d{1,3}(?:[ .,  ']\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`
const CUR = String.raw`(€|\$|£|¥|\b[A-Z]{3}\b)`
const RE = new RegExp(CUR + String.raw`\s?` + NUM + '|' + NUM + String.raw`\s?` + CUR, 'g')

const currencyOf = (token) => (SYMBOLS[token] !== undefined ? SYMBOLS[token] : (CODES.has(token) ? token : null))

/** « 1.234,56 », « 1,234.56 », « 49,90 », « 1 234 » -> a number (two decimals at most), or null. */
export function parseNumber (raw) {
  const s = String(raw).replace(/[   ']/g, '')
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  let out
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = Math.max(lastDot, lastComma)
    out = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1)
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ','
    const parts = s.split(sep)
    if (parts.length > 2) out = parts.join('') // « 1.234.567 »: thousands
    else if (parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && parts[0] !== '0') out = parts.join('') // « 1.234 »: thousands
    else out = parts[0] + '.' + parts[1]
  } else out = s
  const n = Number(out)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

/** Every amount of a text with its currency. An amount with no currency next to it is not an amount here (a quantity, a year, a postcode). */
export function moneyIn (text) {
  const out = []
  if (typeof text !== 'string') return out
  RE.lastIndex = 0
  for (let m = RE.exec(text); m !== null; m = RE.exec(text)) {
    const currency = currencyOf(m[1] !== undefined ? m[1] : m[4])
    const value = parseNumber(m[2] !== undefined ? m[2] : m[3])
    if (currency === null || value === null || value <= 0 || value > MAX_AMOUNT) continue
    out.push({ value, currency })
  }
  return out
}

export const keyOf = (a) => a.currency + ':' + (Math.round(a.value * 100) / 100).toFixed(2)

export function tally (list) {
  const t = new Map()
  for (const a of list) t.set(keyOf(a), (t.get(keyOf(a)) ?? 0) + 1)
  return t
}

/** The amounts shown now that were not shown, or were shown fewer times, before: what appeared after the owner looked. */
export function grown (before, after) {
  const out = []
  for (const [k, n] of after) if (n > (before.get(k) ?? 0)) out.push(k)
  return out
}

export const mentions = (t, amount) => t.has(keyOf(amount))

/** The amount is the biggest the page shows, and the page shows only that currency: a total is not smaller than a line of it, and a conversion is not guessed. */
export function isLargest (t, amount) {
  for (const k of t.keys()) {
    const [cur, v] = [k.slice(0, 3), Number(k.slice(4))]
    if (cur !== amount.currency) return false
    if (v > amount.value) return false
  }
  return true
}

/** « 12.5 » -> « 12.50 EUR »: how an amount is written for the owner (the card and the panel). */
export const showAmount = (a) => (a === null || a === undefined ? '' : (Math.round(a.value * 100) / 100).toFixed(2) + ' ' + a.currency)

/**
 * May this payment go WITHOUT the owner's approval? `card`: `{ payMode, hasCvv, autoLimit, currency }` (the card's own settings, read from the sealed secret);
 * `amount`: `{ value, currency }` as read from the page, or null; `largest`: `isLargest` of the page; `sameOrigin`: every card field and the form's destination are on the page's own site.
 * Every doubt asks. Returns `{ auto: boolean, reason }`; `reason` is a short code the panel words for the owner.
 */
export function decideMode ({ card, amount, largest = false, sameOrigin = false }) {
  if (card === null || typeof card !== 'object' || card.payMode !== 'auto') return { auto: false, reason: 'mode_ask' }
  if (card.hasCvv !== true) return { auto: false, reason: 'no_cvv' }
  if (!(typeof card.autoLimit === 'number' && card.autoLimit > 0)) return { auto: false, reason: 'no_limit' }
  if (typeof card.currency !== 'string' || card.currency === '') return { auto: false, reason: 'no_currency' }
  if (amount === null || amount === undefined || !(amount.value > 0)) return { auto: false, reason: 'no_amount' }
  if (amount.currency !== card.currency) return { auto: false, reason: 'other_currency' }
  if (Math.round(amount.value * 100) > Math.round(card.autoLimit * 100)) return { auto: false, reason: 'above_limit' }
  if (largest !== true) return { auto: false, reason: 'amount_not_largest' }
  if (sameOrigin !== true) return { auto: false, reason: 'foreign_form' }
  return { auto: true, reason: 'auto' }
}

/** The owner's words for each reason a payment asks (English, French): what the panel says under « Why you are asked ». */
export const WHY_ASKS = Object.freeze({
  mode_ask: { en: 'This card is set to ask for each payment.', fr: 'Cette carte est réglée pour demander à chaque paiement.' },
  no_cvv: { en: 'No security code is saved for this card: type it here.', fr: 'Aucun code de sécurité n’est enregistré pour cette carte : saisis-le ici.' },
  no_limit: { en: 'This card has no maximum amount for automatic payment.', fr: 'Cette carte n’a pas de montant maximum pour le paiement automatique.' },
  no_currency: { en: 'This card has no currency set, so the maximum amount cannot be compared.', fr: 'Cette carte n’a pas de devise, le montant maximum ne peut donc pas être comparé.' },
  no_amount: { en: 'The amount could not be read on the page.', fr: 'Le montant n’a pas pu être lu sur la page.' },
  other_currency: { en: 'The amount is not in the card’s currency.', fr: 'Le montant n’est pas dans la devise de la carte.' },
  above_limit: { en: 'The amount is above the maximum you set for automatic payment.', fr: 'Le montant dépasse le maximum que tu as fixé pour le paiement automatique.' },
  amount_not_largest: { en: 'The page shows a larger amount, or another currency, next to this one.', fr: 'La page montre un montant plus grand, ou une autre devise, à côté de celui-ci.' },
  foreign_form: { en: 'The card is typed on another website than the shop’s own page.', fr: 'La carte se saisit sur un autre site que la page de la boutique.' },
  not_own_chat: { en: 'This payment was asked by a team, a sub-agent, an outside assistant, Telegram/WhatsApp or a cloud computer: a card pays by itself only from your own chat.', fr: 'Ce paiement est demandé par une équipe, un sous-agent, un assistant extérieur, Telegram/WhatsApp ou un ordinateur cloud : une carte ne paie seule que depuis ta propre conversation.' }
})
