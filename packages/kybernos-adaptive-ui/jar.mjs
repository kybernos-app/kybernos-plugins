// One list kept in one file of this computer, which only the person reads: written whole or not at all, and put aside, never written over, when it is damaged.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** `name` is the key of the list in the file, `sound(entry)` the entry checked again at each reading (the file is the person's and may have been touched), or null. */
export function openJar ({ file, name, sound, now = Date.now }) {
  return {
    read () {
      let text
      try { text = readFileSync(file(), 'utf8') } catch (e) { if (e.code === 'ENOENT') return []; throw e }
      try {
        const saved = JSON.parse(text)
        if (saved?.v === 1 && Array.isArray(saved[name])) return saved[name].map(sound).filter(Boolean)
      } catch (e) { /* put aside below */ }
      renameSync(file(), file() + '.damaged-' + now()) // never written over: the person can get it back
      return []
    },
    write (entries) {
      const path = file()
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      writeFileSync(path + '.tmp', JSON.stringify({ v: 1, [name]: entries }, null, 1) + '\n', { mode: 0o600 })
      renameSync(path + '.tmp', path)
    }
  }
}
