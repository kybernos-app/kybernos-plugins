// kybernos-vault — the brand of a payment card, from the first digits of its number. Pure. The same rules as the maquette of lot 3
// (docs/dev/vault-and-payments/maquette-lot3): the brand is DETECTED, never typed. An unknown number gives null.
//
//   cardBrand('4242 4242 4242 4242') -> { id: 'visa', name: 'Visa' }
//
// Ids: visa, mastercard, amex, diners, jcb, discover, unionpay. The order matters only where two prefixes could overlap (none do today).
const BRANDS = [
  { id: 'amex', name: 'American Express', test: /^3[47]/ },
  // 51-55, and the 2221-2720 range Mastercard added in 2017.
  { id: 'mastercard', name: 'Mastercard', test: /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/ },
  { id: 'visa', name: 'Visa', test: /^4/ },
  { id: 'diners', name: 'Diners Club', test: /^(36|30[0-5])/ },
  { id: 'jcb', name: 'JCB', test: /^35(2[89]|[3-8])/ },
  { id: 'discover', name: 'Discover', test: /^(6011|65|64[4-9])/ },
  { id: 'unionpay', name: 'UnionPay', test: /^62/ }
]

export const CARD_BRANDS = Object.freeze(BRANDS.map(({ id, name }) => ({ id, name })))

/** `{ id, name }` of the brand of `number` (spaces and dashes ignored), or null when it is not a known one or has too few digits to tell. */
export function cardBrand (number) {
  const digits = String(number ?? '').replace(/[\s-]/g, '')
  if (!/^\d+$/.test(digits)) return null
  for (const b of BRANDS) if (b.test.test(digits)) return { id: b.id, name: b.name }
  return null
}
