// kybernos-guard: plans that worked, kept to be proposed again. PREPARED, OFF (`computerRecipes: false`): nothing is kept or read until the setting is on.
//
// A recipe is the steps of one request, word for word, for one application at one version. It is only a suggestion given with the window: the chat's model still sends the call, every step
// is still matched, checked and asked about like any other, so a recipe gives no right. The first failure forgets it. In memory only: the steps hold what the person had written.
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'

const MAX = 100
const run = (file, args) => new Promise((resolve) => execFile(file, args, { timeout: 2000 }, (e, out) => resolve(e ? '' : String(out).trim())))

/** The version of an application, or null when it is not known for certain (then nothing is kept). Nothing is started. */
export async function appVersion (bundleId, exec = run) {
  if (!/^[\w.-]+$/.test(String(bundleId || ''))) return null
  const found = (await exec('/usr/bin/mdfind', ['kMDItemCFBundleIdentifier == "' + bundleId + '"'])).split('\n').filter((p) => p.endsWith('.app'))
  if (found.length !== 1) return null
  return await exec('/usr/bin/plutil', ['-extract', 'CFBundleVersion', 'raw', found[0] + '/Contents/Info.plist']) || null
}

export function createRecipes ({ enabled, version = appVersion }) {
  const kept = new Map()
  const keyOf = async (bundleId, request) => {
    if (enabled() !== true || !bundleId || !String(request || '').trim()) return null
    const v = await version(bundleId)
    return v === null ? null : createHash('sha256').update(JSON.stringify([bundleId, v, String(request).normalize('NFC').replace(/\s+/g, ' ').trim()])).digest('hex')
  }
  return {
    async find (bundleId, request) { const k = await keyOf(bundleId, request); return k === null ? null : kept.get(k) || null },
    async keep (bundleId, request, steps) {
      const k = await keyOf(bundleId, request)
      if (k === null) return
      kept.set(k, JSON.parse(JSON.stringify(steps)))
      if (kept.size > MAX) kept.delete(kept.keys().next().value)
    },
    async forget (bundleId, request) { const k = await keyOf(bundleId, request); if (k !== null) kept.delete(k) },
    size: () => kept.size
  }
}
