// kybernos-vault — hide known secret values in text the model could read (tool results, page text, logs). Pure.
//
// The values come from the vault itself, so this is an exact search, not a guess: each value is hidden as it is, URL-encoded,
// base64-encoded and JSON-escaped (the ways a page or a command echoes it back). Very short values (under 4 characters) are not
// searched: hiding "1" would damage every text, and such a value is not a secret worth the damage.
export const MASK = '[hidden]'
export const MIN_LENGTH = 4

function variants (value) {
  const out = new Set([value])
  try { out.add(encodeURIComponent(value)) } catch (e) { /* a lone surrogate */ }
  out.add(Buffer.from(value, 'utf8').toString('base64'))
  out.add(Buffer.from(value, 'utf8').toString('base64').replace(/=+$/, ''))
  out.add(JSON.stringify(value).slice(1, -1))
  return [...out].filter((v) => v.length >= MIN_LENGTH)
}

/** `secrets`: the strings to hide. Returns `mask(text) -> text`; longest values first so one never leaves the tail of another. */
export function createMasker (secrets) {
  const needles = [...new Set((Array.isArray(secrets) ? secrets : []).filter((s) => typeof s === 'string' && s.length >= MIN_LENGTH).flatMap(variants))]
    .sort((a, b) => b.length - a.length)
  return function mask (text) {
    if (typeof text !== 'string' || needles.length === 0) return text
    let out = text
    for (const n of needles) if (out.includes(n)) out = out.split(n).join(MASK)
    return out
  }
}
