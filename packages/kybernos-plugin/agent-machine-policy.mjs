// Machine policy of one AI agent, kept in its own `kyber.yml` under `machine:`:
//
//   machine:
//     size: any | small | medium | large   largest machine it may use (any by default)
//     gpu: any | no                        whether it may use a graphics card (any by default)
//
// The policy is changed only by the person's page (`kybers/save` with `machine`). It names limits; it never creates, reserves or pays for a machine.
// The original file is patched line by line so comments and keys this module does not know stay untouched.

export const MACHINE_SIZES = Object.freeze(['any', 'small', 'medium', 'large'])
export const MACHINE_GPUS = Object.freeze(['any', 'no'])
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** `{ size?, gpu? }` from a write request, both keys required and checked. */
export function normalizeMachinePolicy (raw) {
  if (!plain(raw) || !Object.hasOwn(raw, 'size') || !Object.hasOwn(raw, 'gpu')) return { ok: false, error: 'invalid_machine' }
  const { size, gpu } = raw
  if (typeof size !== 'string' || !MACHINE_SIZES.includes(size) || typeof gpu !== 'string' || !MACHINE_GPUS.includes(gpu)) return { ok: false, error: 'invalid_machine' }
  return { ok: true, policy: { size, gpu } }
}

/** What a `machine:` block says. An unknown value marks the block invalid, so the runtime can fail closed instead of guessing. */
export function parseMachinePolicy (text) {
  const out = { size: 'any', gpu: 'any', invalid: false }
  const lines = String(text ?? '').replace(/\r/g, '').split('\n')
  let inBlock = false
  for (const raw of lines) {
    if (!inBlock) {
      if (/^machine:\s*(?:#.*)?$/.test(raw)) { inBlock = true; continue }
      if (/^machine:\s*\S/.test(raw)) out.invalid = true
      continue
    }
    if (raw.trim() === '' || /^\s*#/.test(raw)) continue
    if (!/^\s/.test(raw)) break
    if (!/^ {2}[A-Za-z_][A-Za-z0-9_-]*:/.test(raw)) { out.invalid = true; continue }
    const m = /^ {2}([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(raw)
    if (m === null) { out.invalid = true; continue }
    if (m[1] !== 'size' && m[1] !== 'gpu') continue
    const v = m[2].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '')
    if (m[1] === 'size') {
      if (MACHINE_SIZES.includes(v)) out.size = v
      else out.invalid = true
    } else if (MACHINE_GPUS.includes(v)) out.gpu = v
    else out.invalid = true
  }
  return out
}

const blockEnd = (lines, start) => {
  let end = start + 1
  while (end < lines.length) {
    const line = lines[end]
    if (line.trim() === '') {
      let next = end
      while (next < lines.length && lines[next].trim() === '') next += 1
      if (next < lines.length && /^\s/.test(lines[next])) { end = next; continue }
      break
    }
    if (!/^\s/.test(line)) break
    end += 1
  }
  return end
}

/** The line after which a new top-level section is inserted: after `budget:` when present, else after `mission:`, else the end. */
const insertionPoint = (lines) => {
  for (const key of ['budget', 'mission']) {
    const at = lines.findIndex((l) => new RegExp('^' + key + ':\\s*(?:#.*)?$').test(l))
    if (at >= 0) return blockEnd(lines, at)
  }
  return lines.length
}

/**
 * Patches the `machine:` block of a kyber.yml. Both default values remove the block, so a record that only uses defaults stays as it was.
 * `{ ok: true, text }` or `{ ok: false, error: 'invalid_machine' }`; the original text is never changed on failure.
 */
export function applyMachinePolicy (text, raw) {
  const checked = normalizeMachinePolicy(raw)
  if (checked.ok !== true) return checked
  const policy = checked.policy
  const source = String(text ?? '')
  const hadTrailing = source.endsWith('\n')
  const lines = source.replace(/\r/g, '').split('\n')
  if (hadTrailing) lines.pop()
  const start = lines.findIndex((l) => /^machine:(?:\s|$)/.test(l))
  const block = policy.size === 'any' && policy.gpu === 'any' ? [] : ['machine:', '  size: ' + policy.size, '  gpu: ' + policy.gpu]
  let next
  if (start >= 0) {
    next = lines.slice(0, start).concat(block, lines.slice(blockEnd(lines, start)))
  } else if (block.length === 0) {
    return { ok: true, text: source }
  } else {
    const at = insertionPoint(lines)
    next = lines.slice(0, at).concat(block, lines.slice(at))
  }
  const out = next.join('\n') + (hadTrailing ? '\n' : '')
  const readBack = parseMachinePolicy(out)
  if (readBack.invalid || readBack.size !== policy.size || readBack.gpu !== policy.gpu) return { ok: false, error: 'invalid_machine' }
  return { ok: true, text: out }
}
