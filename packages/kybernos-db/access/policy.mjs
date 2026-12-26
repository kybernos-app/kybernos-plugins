// Where the rights of this Kybernos are kept: one private file beside the apps (`rights.json`), never a table of an app, so no tool of an agent and no import can write in it.
//
//   read()                 `{ state: 'off' | 'on' | 'broken', policy, revision }`. No file is `off`: everything works as it did before there were rights. A file that is there and cannot be
//                          understood is `broken`, and access/guard.mjs then refuses everybody but the owner: a damaged file must not open the doors
//   save(raw, revision)    the whole policy, only over the revision that was read: two people who change the rights at once do not undo each other

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { emptyPolicy, normalizePolicy } from '../core/index.mjs'

const no = (code, message, extra) => ({ ok: false, code, message, ...extra })
const printOf = (text) => createHash('sha256').update(text).digest('base64url').slice(0, 16)

export function openPolicy (file) {
  let kept = null
  const read = () => {
    let stamp
    try { const s = statSync(file); stamp = s.ino + ':' + s.size + ':' + s.mtimeMs } catch (e) {
      if (e.code === 'ENOENT') return { state: 'off', policy: emptyPolicy(), revision: 'none' }
      return { state: 'broken', policy: emptyPolicy(), revision: 'broken' }
    }
    if (kept !== null && kept.stamp === stamp) return kept.value
    let value
    try {
      const raw = readFileSync(file, 'utf8')
      const { version, ...rest } = JSON.parse(raw)
      const r = version === 1 ? normalizePolicy(rest) : { ok: false }
      value = { state: !r.ok ? 'broken' : r.policy.on ? 'on' : 'off', policy: r.ok ? r.policy : emptyPolicy(), revision: printOf(raw) }
    } catch (e) { value = { state: 'broken', policy: emptyPolicy(), revision: 'broken' } }
    kept = { stamp, value }
    return value
  }
  return {
    read,
    save (raw, revision) {
      const now = read()
      if (revision !== now.revision) return no('changed', 'the rights were changed by somebody else in the meantime: read them again')
      const r = normalizePolicy(raw)
      if (!r.ok) return no('invalid', 'the rights were not understood', { errors: r.errors })
      const text = JSON.stringify({ version: 1, ...r.policy })
      try {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
        writeFileSync(file + '.tmp', text, { mode: 0o600 })
        renameSync(file + '.tmp', file)
      } catch (e) { return no('failed', 'the rights could not be kept: nothing was changed') }
      kept = null
      return { ok: true, ...read() }
    },
  }
}
