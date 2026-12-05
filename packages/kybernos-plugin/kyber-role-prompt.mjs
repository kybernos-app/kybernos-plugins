// The exact text of a role's `prompt: |` block in a kyber.yml, as a YAML reader gets it: the block's lines without their indentation,
// joined with line breaks. The team page's own reader (parseKyber in index.js) keeps a short one-line summary of a block (joined with
// spaces, cut at 600 characters): enough for a card, not to check that a saved text of several lines and headings was written as sent.
// Returns null when the role or a literal block is not found (the caller then keeps its own check).
export function readRolePromptBlock (text, roleId) {
  const lines = String(text === null || text === undefined ? '' : text).replace(/\r/g, '').split('\n')
  const indentOf = (l) => l.length - l.replace(/^ +/, '').length
  let rolesAt = -1
  for (let i = 0; i < lines.length; i += 1) { if (/^roles:\s*$/.test(lines[i])) { rolesAt = i; break } }
  if (rolesAt < 0) return null
  let end = lines.length
  for (let i = rolesAt + 1; i < lines.length; i += 1) { if (lines[i].trim() !== '' && indentOf(lines[i]) === 0) { end = i; break } }
  let at = -1
  let entryIndent = 0
  for (let i = rolesAt + 1; i < end; i += 1) {
    const m = /^(\s*)-\s*id:\s*(.*)$/.exec(lines[i])
    if (m !== null && m[2].trim().replace(/^["']|["']$/g, '') === String(roleId)) { at = i; entryIndent = indentOf(lines[i]); break }
  }
  if (at < 0) return null
  for (let i = at + 1; i < end; i += 1) {
    if (lines[i].trim() !== '' && indentOf(lines[i]) <= entryIndent) break
    const pm = /^(\s*)prompt:\s*\|([-+]?)\s*$/.exec(lines[i])
    if (pm === null) continue
    const keyIndent = pm[1].length
    const body = []
    let bodyIndent = -1
    for (let j = i + 1; j < end; j += 1) {
      const l = lines[j]
      if (l.trim() === '') { body.push(''); continue }
      if (indentOf(l) <= keyIndent) break
      if (bodyIndent < 0) bodyIndent = indentOf(l)
      body.push(l.slice(Math.min(bodyIndent, indentOf(l))))
    }
    while (body.length > 0 && body[body.length - 1] === '') body.pop()
    return body.join('\n')
  }
  return null
}
