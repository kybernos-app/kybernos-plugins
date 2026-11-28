// The files a patch of the engine's `apply_patch` tool touches (DSH 0.2.3-alpha.3), read from the header lines of the patch itself.
//
// The engine trims a header line before it reads it, so blanks before « *** » count here too: a header missed here would be a file written
// without a question. A « Move to » counts as a move only where the engine reads it as one (right after its « Update File » line, no blank
// before it); anywhere else its path is simply one more file, never a replacement of the file named before it.
//
// Pure, no import.

const HEADER = /^[\s\u0085]*\*\*\* (Add File|Update File|Delete File|Move to): ([\s\S]+)$/
const KINDS = { 'Add File': 'add', 'Update File': 'update', 'Delete File': 'delete', 'Move to': 'update' }

/** The operations in the patch's order: `{ kind: 'add'|'update'|'delete'|'move', path, to? }`. */
export const patchOps = (input) => {
  const ops = []
  let updateAt = -1
  const lines = typeof input === 'string' ? input.split(/\r?\n/) : []
  for (let i = 0; i < lines.length; i += 1) {
    const m = HEADER.exec(lines[i])
    if (m === null) continue
    const path = m[2].trim()
    if (path === '') continue
    if (m[1] === 'Move to' && updateAt === i - 1 && lines[i].startsWith('*** ')) {
      const moved = ops[ops.length - 1]
      moved.kind = 'move'
      moved.to = path
      continue
    }
    if (m[1] === 'Update File') updateAt = i
    ops.push({ kind: KINDS[m[1]], path })
  }
  return ops
}

/** Every path the patch names, the two ends of a move included. */
export const patchPaths = (input) => patchOps(input).flatMap((op) => (op.to === undefined ? [op.path] : [op.path, op.to]))

const NAMES_PER_VERB = 3
const shortPath = (p) => {
  const flat = p.replace(/\p{Cc}|\s+/gu, ' ')
  return flat.length > 40 ? '…' + flat.slice(-39) : flat
}

/** What the person reads before a patch: what happens to which file, what is lost first. Never a line of the patch. */
export const patchShown = (input) => {
  const ops = patchOps(input)
  const said = []
  for (const [kind, verb] of [['delete', 'delete'], ['move', 'move'], ['add', 'create'], ['update', 'change']]) {
    const names = [...new Set(ops.filter((op) => op.kind === kind).map((op) => shortPath(op.path) + (op.to === undefined ? '' : ' to ' + shortPath(op.to))))]
    if (names.length === 0) continue
    const more = names.length - NAMES_PER_VERB
    said.push(verb + ' ' + names.slice(0, NAMES_PER_VERB).join(', ') + (more > 0 ? ' and ' + more + ' more' : ''))
  }
  if (said.length === 0) return 'Change files (the list of files could not be read)'
  const text = said.join('; ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
