// kybernos-vault — the words of a payment request, for the owner (the payment panel beside the chat). Pure: the panel only draws what this returns, so the wording is tested in Node.
//
//   paymentCard(summary) -> { title: {en, fr}, rows: [{ key, label: {en, fr}, value }], why: {en, fr} | null, notes: {en, fr}[], needsCvv: boolean, warn: {en, fr}[] }
//
// `summary` is what Hands lists for a request waiting for the owner (hands-ops-pay.mjs `summaryOf`): the card (name, brand, last four digits), the shop, the page, where each card field lives,
// the submit button's label, the amount, why the owner is asked. It never holds the card number, the expiry or the security code, so neither can appear here. What the owner types in the panel
// (the code, when none is saved) goes to the approval route and nowhere else.
import { showAmount, WHY_ASKS } from './vault-pay-amount.mjs'

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const host = (origin) => String(origin ?? '').replace(/^https?:\/\//, '')
const cardName = (c) => clip(c?.name, 80) + (c?.last4 ? ' •••• ' + clip(c.last4, 4) : '')

/** The limits the owner is told about, in the panel and in docs/vault.md: said every time, not hidden in a document. */
export const LIMITS = Object.freeze({
  en: 'Limits: a stored card cannot make your bank enforce the amount or the shop; amounts inside a payment frame or an image are not seen; this is not a PCI certification.',
  fr: 'Limites : une carte enregistrée ne permet pas à ta banque d’imposer le montant ni la boutique ; les montants dans un cadre de paiement ou une image ne sont pas vus ; ce n’est pas une certification PCI.'
})
export const NEVER_SEEN = Object.freeze({
  en: 'The assistant never sees the card number or the code: the vault types them and sends the form. “Sent” is not “paid”: the assistant then reads the shop’s page and tells you what it says.',
  fr: 'L’assistant ne voit jamais le numéro de la carte ni le code : le coffre les saisit et envoie le formulaire. « Envoyé » ne veut pas dire « payé » : l’assistant lit ensuite la page de la boutique et te dit ce qu’elle affiche.'
})
export const APP_ONLY = Object.freeze({
  en: 'A payment is approved here, in the Kybernos app on this computer. Telegram and WhatsApp cannot approve it: they only send you here.',
  fr: 'Un paiement s’approuve ici, dans l’application Kybernos de cet ordinateur. Telegram et WhatsApp ne peuvent pas l’approuver : ils t’y envoient seulement.'
})

export function paymentCard (s) {
  const shop = host(s?.shop?.origin)
  const amount = showAmount(s?.amount)
  const foreignHost = host(s?.fields?.[0]?.origin)
  const warn = []
  if (s?.foreign === true) {
    const sendsTo = s.formAction && host(s.formAction) !== foreignHost ? host(s.formAction) : null
    const parts = {
      en: ['The card is typed on ', ', a different website from the shop’s page', ', and the form sends it to ', '. Approve only if you expect that.'],
      fr: ['La carte se saisit sur ', ', un autre site que la page de la boutique', ', et le formulaire l’envoie à ', '. N’approuve que si tu t’y attends.']
    }
    const say = (l) => parts[l][0] + foreignHost + parts[l][1] + (sendsTo !== null ? parts[l][2] + sendsTo : '') + parts[l][3]
    warn.push({ en: say('en'), fr: say('fr') })
  }
  const roles = new Set((s?.fields ?? []).map((f) => f.role))
  const codeRow = s?.needsCvv === true
    ? { en: 'You type it below. It goes to the card form and nowhere else.', fr: 'Tu le saisis ci-dessous. Il va dans le formulaire de la carte et nulle part ailleurs.' }
    : roles.has('cvv')
      ? { en: 'The saved code is used.', fr: 'Le code enregistré est utilisé.' }
      : { en: 'This form asks for none.', fr: 'Ce formulaire n’en demande pas.' }
  const rows = [
    { key: 'card', label: { en: 'Card', fr: 'Carte' }, value: cardName(s?.card) },
    { key: 'shop', label: { en: 'Shop', fr: 'Boutique' }, value: shop },
    { key: 'page', label: { en: 'Page', fr: 'Page' }, value: clip(s?.shop?.url, 200) },
    { key: 'amount', label: { en: 'Amount shown on the page', fr: 'Montant affiché sur la page' }, value: amount },
    { key: 'button', label: { en: 'Button pressed', fr: 'Bouton pressé' }, value: clip(s?.submit?.label, 40) || '—' },
    { key: 'code', label: { en: 'Security code', fr: 'Code de sécurité' }, value: codeRow }
  ]
  const why = s?.mode?.reason !== undefined && WHY_ASKS[s.mode.reason] !== undefined ? WHY_ASKS[s.mode.reason] : null
  return {
    title: { en: 'Pay ' + amount + ' to ' + shop + '?', fr: 'Payer ' + amount + ' à ' + shop + ' ?' },
    rows, why, warn,
    notes: [
      { en: 'Lasts: this payment only. It ends after 15 minutes, if you write a new message in this chat, press Stop, or edit the card.', fr: 'Durée : ce paiement seulement. Il se termine au bout de 15 minutes, si tu écris un nouveau message dans cette conversation, si tu appuies sur Stop ou si tu modifies la carte.' },
      NEVER_SEEN, LIMITS, APP_ONLY
    ],
    needsCvv: s?.needsCvv === true
  }
}
