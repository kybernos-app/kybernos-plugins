// What plain rules can spot without any model: data with a shape (an e-mail address, a phone number, an IBAN, a card, a street, a key) and a
// name behind a title (« Mme Claire Fontaine »). They run in every mode, beside PII-Tracer or alone. A name with no title is not theirs.
// Words to look for are written as patterns, never as strings. Pure: no file, no network, no clock.

const EMAIL = /[\p{L}\p{N}](?:[\p{L}\p{N}._%+-]*[\p{L}\p{N}_%+-])?@[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu
const PHONE = /(?<![\w.,/:@-])(?:(?:\+|00)33[ .-]?(?:\(0\))?[ .-]?[1-9](?:[ .-]?\d{2}){4}|0[1-9](?:[ .-]?\d{2}){4}|\+(?!33)\d{1,3}(?:[ .-]?\(?\d{2,4}\)?){2,4}|(?:\+?1[ .-]?)?\(\d{3}\) ?\d{3}[ .-]\d{4}|(?:\+?1[ .-])?\d{3}[.-]\d{3}[.-]\d{4})(?![\w/-]|[.,]\d)/g
const STREET_FR = /(?<![\p{L}\p{N}])\d{1,4} ?(?:bis|ter|quater)?,? (?:[Rr]ue|[Aa]venue|[Aa]v\.|[Bb]oulevard|[Bb]d\.?|[Bb]lvd|[Aa]ll[ée]e|[Ii]mpasse|[Qq]uai|[Cc]hemin|[Rr][ée]sidence|[Ll]otissement|[Ff]aubourg)(?: (?:d[eu]s?|la|les?))*(?: (?:[ld]['’])?[\p{L}][\p{L}'’-]{2,})(?: (?:(?:d[eu]s?|la|les?) )?\p{Lu}[\p{L}'’-]*){0,3}(?:,? \d{5}(?: \p{Lu}[\p{L}'’-]+)?)?/gu
const STREET_EN = /(?<![\p{L}\p{N}])\d{1,5} (?:\p{Lu}[\p{L}'’.-]+ ){1,3}(?:Street|Avenue|Road|Lane|Drive|Boulevard|Court|Terrace|Crescent|St|Ave|Rd|Ln|Dr|Blvd|Ct)(?![\p{L}\p{N}])/gu
const IBAN = /(?<![\p{L}\p{N}])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?(?![\p{L}\p{N}])/gu
const CARD = /(?<![\d.,-])(?:\d[ -]?){12,18}\d(?![\d]|[.,]\d)/g
const SECU_FR = /(?<!\d)[12] ?\d{2} ?(?:0[1-9]|1[0-2]|[2-9]\d) ?(?:\d{2}|2[AB]) ?\d{3} ?\d{3} ?\d{2}(?!\d)/g
const SSN = /\b(?:ssn|social security)\b[^\n\d]{0,20}(\d{3}-?\d{2}-?\d{4})(?!\d)/gi
const KEY = /(?<![\w-])(?:sk-[\w-]{16,}|sk_(?:live|test)_\w{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})/g
const PASSWORD = /(?<![\p{L}])(?:mot de passe|mdp|password|passcode|pwd)(?![\p{L}])[^\S\n]?(?:wifi |du compte )?(?:est|is|:|=)+[^\S\n]?["'«“]?[^\S\n]?((?=\S*\d)(?=\S*\p{L})[^\s"'»”,;]{6,})/giu
const TITLE = /(?<![\p{L}])(?:M\.|Mme|Mlle|Monsieur|Madame|Dr\.?|Docteur|Mr\.?|Mrs\.?|Ms\.?|Miss) ((?:\p{Lu}[\p{L}'’-]+)(?: \p{Lu}[\p{L}'’-]+){0,2})/gu

// « le patient David Ortiz »: a first name and a name after the word, never one capital alone (« Client Server »: see the stop list).
const ROLE = /(?<![\p{L}])(?:[Pp]atiente?|[Cc]liente?|[Ll]ocataire|[Ss]alariée?|[Ee]mployée?|[Ee]mployee|[Tt]enant|[Cc]ustomer) ((?!Server|Side|Success|Support|Service|Portal|Care|Experience)\p{Lu}\p{Ll}[\p{L}'’-]* \p{Lu}\p{Ll}[\p{L}'’-]*)/gu

const digits = (s) => s.replace(/\D/g, '')
const luhn = (s) => { let n = 0; for (let i = 0; i < s.length; i++) { let d = Number(s[s.length - 1 - i]); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 } n += d } return n % 10 === 0 }
const ibanOk = (s) => {
  if (s.length < 15 || s.length > 34) return false
  let r = 0
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of (c >= 'A' && c <= 'Z' ? String(c.charCodeAt(0) - 55) : c)) r = (r * 10 + Number(d)) % 97
  return r === 1
}
/** The valid IBAN at the head of a run (the capitals after it may read as part of it), or null. */
const ibanIn = (run) => {
  for (let n = run.length; n >= 15; n--) if (run[n - 1] !== ' ' && ibanOk(run.slice(0, n).replace(/ /g, ''))) return run.slice(0, n)
  return null
}

/** The data the rules see in a text: [{ kind, start, end }], in no particular order, overlaps included. */
export function findByRules (text) {
  const t = String(text)
  const out = []
  const add = (kind, start, value) => { if (value.length > 0) out.push({ kind, start, end: start + value.length }) }
  const all = (kind, re, keep) => { for (const m of t.matchAll(re)) { const v = keep === undefined ? m[0] : keep(m[0]); if (v) add(kind, m.index, v) } }
  const group = (kind, re) => { for (const m of t.matchAll(re)) add(kind, m.index + m[0].lastIndexOf(m[1]), m[1]) }
  all('email', EMAIL)
  all('account', IBAN, ibanIn)
  all('account', CARD, (v) => { const s = digits(v); return /^(?:4|5[1-5]|2[2-7]|3[4-7]|6)/.test(s) && luhn(s) ? v : null })
  all('account', SECU_FR)
  group('account', SSN)
  all('phone', PHONE)
  all('address', STREET_FR)
  all('address', STREET_EN)
  all('secret', KEY)
  group('secret', PASSWORD)
  group('person', TITLE)
  group('person', ROLE)
  return out
}
