// kybernos-db/connect — Billit, the e-invoicing platform: what is sent to it and what its answers mean. Pure, no disk and no network; service.mjs does the calls.
//
//   orderFor({ M, invoice })   the order Billit makes the electronic invoice from, or the reason why this invoice cannot go: { ok: true, order } | { ok: false, code, message }
//   stateOf(order)             what became of it: { network: filed | received | rejected | none, why }
//   billFrom(order)            an invoice a supplier sent, as a row of « Invoices to pay »
//
// Read on https://docs.billit.be on 2026-12-26 (create-sales-invoice, content-requirements-pa, credit-note-pa, franchise-en-base-de-tva, status-content-of-a-sales-invoice).
// The totals are worked out by Billit from the lines, so the lines sent always add up to our own totals, to the cent.

import { blank, cents } from '../core/money.mjs'

export const HOSTS = Object.freeze({ test: 'https://api.sandbox.billit.be', live: 'https://api.billit.be' })
const FRANCHISE = 'TVA non applicable, article 293 B du CGI'
const no = (code, message) => ({ ok: false, code, message })
const digits = (s) => String(s ?? '').replace(/\D/g, '')

/** « 14 rue des Essais, 59000 Lille » in pieces, or null when the postcode and the town are not found. */
export function placeOf (address) {
  const l = String(address ?? '').split(/\r?\n|,/).map((x) => x.trim()).filter((x) => x !== '' && !/^france$/i.test(x))
  const at = l.findLastIndex((x) => /(?:^|\s)\d{5}\s+\S/.test(x))
  if (at < 0) return null
  const [, before, zip, city] = /^(.*?)(?:^|\s)(\d{5})\s+(.+)$/.exec(l[at])
  const street = [...l.slice(0, at), before.trim()].filter((x) => x !== '').join(', ')
  return street === '' ? null : { street, zip, city }
}

/** The lines as they are sent. A line whose price after its discount does not come to the same amount is sent as one, with its quantity in words. */
function linesFor (M, i, sign = 1) {
  return M.linesOf(i.id).map((l) => {
    const net = M.net(l)
    const price = Math.round((l.price ?? 0) * (1 - (l.discount ?? 0) / 100) * 10000) / 10000
    const whole = Math.abs(cents((l.quantity ?? 0) * price) - net) < 0.005
    return { Quantity: sign * (whole ? l.quantity : 1), UnitPriceExcl: whole ? price : net, Description: (whole ? l.title : l.title + ' (' + l.quantity + (blank(l.unit) ? '' : ' ' + l.unit) + ')').slice(0, 1000), VATPercentage: M.rateOf(l) }
  })
}

export function orderFor ({ M, invoice: i }) {
  let kept
  try { kept = JSON.parse(i.frozen) } catch (e) { return no('draft', 'validate it first') }
  const { from, to } = kept
  const c = { ...M.get('contact', i.contact), ...to }
  const kind = M.kindOf(i)
  if (c.kind === 'person' || ['eu', 'world'].includes(c.country)) return no('not_for_platform', 'the platform carries the invoices between French companies: send this one by email')
  // the number of a company may have been missing the day the invoice was validated
  const siren = digits(M.get('contact', i.contact)?.siren || c.siren).slice(0, 9)
  if (siren.length !== 9) return no('no_siren', 'the company number of the customer is missing')
  const place = placeOf(c.address)
  if (place === null) return no('address_shape', 'the address of the customer has no street, or no postcode and town')
  if (String(i.title).length > 35) return no('number_long', 'the number of the invoice is longer than 35 characters')
  const lines = linesFor(M, i)
  // what was paid in advance was billed with its own VAT: it is taken off rate by rate
  if (kind === 'invoice') {
    for (const d of M.depositsOf(i)) {
      const by = new Map(M.byRate(M.linesOf(d.id)).map((g) => [g.rate, g.base]))
      for (const x of M.creditsOf(d)) for (const g of M.byRate(M.linesOf(x.id))) by.set(g.rate, cents((by.get(g.rate) ?? 0) - g.base))
      for (const [rate, base] of by) if (base > 0) lines.push({ Quantity: -1, UnitPriceExcl: base, Description: 'Acompte ' + d.title, VATPercentage: rate })
    }
  }
  const free = lines.some((l) => l.VATPercentage === 0)
  const franchise = free && ((from.regime ?? M.regime()) === 'none' || (kept.notes ?? []).some((n) => /293\s*B/i.test(n)))
  if (free && !franchise) return no('zero_rate', 'a line has no VAT and nothing says why')
  if (franchise && lines.some((l) => l.VATPercentage !== 0)) return no('mixed_rates', 'an invoice exempt from VAT cannot have lines with VAT')
  if (franchise && blank(from.vat_number ?? M.company().vat_number)) return no('no_vat_number', 'write the VAT number of your company first')
  const origin = kind === 'credit' ? M.get('invoice', i.origin) : undefined
  if (kind === 'credit' && origin === undefined) return no('missing', 'the invoice this credit note corrects is not there any more')
  const paid = kind !== 'credit' && !(i.left >= 0.005)
  return {
    ok: true,
    order: {
      OrderType: kind === 'credit' ? 'CreditNote' : 'Invoice', OrderDirection: 'Income', OrderNumber: i.title, OrderDate: i.issue_date, ...(blank(i.due_date) ? {} : { ExpiryDate: i.due_date }),
      Currency: (i.currency || 'eur').toUpperCase(), BusinessProcessType: ({ goods: 'B', services: 'S' }[from.nature] ?? 'M') + (paid ? '2' : '1'),
      ...(blank(i.order) ? {} : { Reference: i.order }), ...(blank(i.subject) ? {} : { OrderTitle: i.subject }), ...(origin === undefined ? {} : { AboutInvoiceNumber: origin.title }),
      ...(franchise ? { VentilationCode: '24', CustomFields: { TaxExemptionReason: FRANCHISE, TaxExemptionReasonCode: 'VATEX-FR-FRANCHISE' } } : {}),
      Customer: {
        PartyType: 'Customer', Name: c.name, ...(blank(c.vat_number) ? {} : { VATNumber: c.vat_number }), ...(blank(c.email) ? {} : { Email: c.email }),
        Identifiers: [{ IdentifierType: 'SIREN', Identifier: siren }, { IdentifierType: 'CTC', Identifier: M.get('contact', i.contact)?.e_address?.trim() || siren }],
        Addresses: [{ AddressType: 'InvoiceAddress', Name: c.name, Street: place.street, Zipcode: place.zip, City: place.city, CountryCode: 'FR' }],
      },
      OrderLines: lines,
    },
  }
}

const words = (v) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240) : '')
export function stateOf (order) {
  const d = order?.CurrentDocumentDeliveryDetails ?? {}
  const why = words(d.DocumentRefusedInfo) || words(d.DocumentDeliveryInfo) || words(d.DocumentRefusedReasonTC) || null
  if (d.DocumentDeliveryStatus === 'Error' || !blank(d.DocumentRefusedDate) || /reject|refus/i.test(d.DocumentDeliveryInfo ?? '')) return { network: 'rejected', why }
  if (d.DocumentDeliveryStatus === 'Delivered' || d.IsDocumentDelivered === true) return { network: 'received', why }
  if (d.DocumentDeliveryStatus === 'Pending' || order?.IsSent === true) return { network: 'filed', why }
  return { network: 'none', why }
}

const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined)
const amount = (v) => (typeof v === 'number' && Number.isFinite(v) ? cents(v) : undefined)
export function billFrom (o) {
  const s = o.Supplier ?? o.CounterParty ?? {}
  const siren = digits((s.Identifiers ?? []).find((x) => x?.IdentifierType === 'SIREN')?.Identifier).slice(0, 9) || (/^FR\w{2}(\d{9})$/.exec(String(s.VATNumber ?? '').replace(/\s/g, ''))?.[1] ?? '')
  const name = words(s.Name || s.DisplayName)
  if (name === '' || blank(o.OrderNumber)) return null
  return {
    ref: String(o.OrderID), seller: { name, siren: siren.length === 9 ? siren : undefined, vat_number: words(s.VATNumber) || undefined }, file: o.OrderPDF?.FileID,
    values: { title: String(o.OrderNumber).slice(0, 100), subject: words(o.OrderTitle) || undefined, issue_date: day(o.OrderDate), due_date: day(o.ExpiryDate), subtotal: amount(o.TotalExcl), vat: amount(o.TotalVAT), total: amount(o.TotalIncl) },
  }
}
