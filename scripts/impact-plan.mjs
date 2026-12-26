// Plan a committed integration candidate. Unknown boundaries cost a full run.
import { execFileSync } from 'node:child_process'
import { join, posix } from 'node:path'
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trimEnd()
const owner = path => /^(packages|skills|services)\/([\w.-]+)\//.exec(path)?.[2]

export function impact (changed, jobs, consumers) {
  const full = reason => ({ jobs, full: true, reason })
  if (!changed.length) return full('no scoped diff')
  const affected = new Set()
  const paths = new Set(changed)
  for (const path of paths) {
    if (path.startsWith('sources/kybernos-plugin-client/')) { paths.add('packages/kybernos-plugin/client.js'); continue }
    if (path.startsWith('scripts/test-') && !changed.includes(path)) continue
    const name = owner(path)
    const sensitive = /(?:package\.json|lock\.\w+|\.lock|\.sql|\.node)$/.test(path) || /^kybernos-(maintenance|vault|sessions|gate|auth)$/.test(name)
    if (!name || (changed.includes(path) && sensitive)) return full('shared or sensitive change')
    if (!jobs.some(j => owner(j.rel) === name)) return full('untested component: ' + name)
    affected.add(name)
    for (const consumer of consumers(path)) paths.add(consumer)
  }
  const selected = jobs.filter(j => j.rel.startsWith('scripts/') || affected.has(owner(j.rel)))
  return { jobs: selected, full: selected.length === jobs.length, reason: [...affected].join(', ') }
}

export function snapshot (root, dev) {
  if (git(root, 'status', '--porcelain', '--untracked-files=normal')) throw Error('Commit or isolate pending changes before validation')
  const head = git(root, 'rev-parse', 'HEAD')
  const base = dev ? git(root, 'rev-parse', 'refs/heads/dev') : null
  if (base && git(root, 'merge-base', base, head) !== base) throw Error('Merge dev into this worktree first')
  return { head, base }
}

export function planDev (root, { base, head }, jobs) {
  const files = git(root, 'diff', '--name-only', '--no-renames', '-z', base, head, '--').split('\0').filter(Boolean)
  if (files.some(f => !owner(f) && !f.startsWith('sources/kybernos-plugin-client/'))) return { jobs, full: true, reason: 'shared change' }
  const reverse = new Map()
  const link = (target, file) => {
    if (!reverse.has(target)) reverse.set(target, new Set())
    reverse.get(target).add(file)
  }
  const tracked = git(root, 'ls-files', '-z', '--', 'packages', 'skills', 'services', 'sources', 'scripts').split('\0')
    .filter(file => /\.(?:[cm]?[jt]sx?|html|json|py|sh|css)$/.test(file))
  if (tracked.some(file => !lstatSync(join(root, file)).isFile())) return { jobs, full: true, reason: 'non-regular source' }
  const packages = new Map()
  for (const file of tracked.filter(f => /^packages\/[^/]+\/package\.json$/.test(f))) {
    const { name } = JSON.parse(readFileSync(join(root, file), 'utf8'))
    if (name) packages.set(name, posix.dirname(file))
  }
  for (const file of tracked) {
    if (file === 'scripts/impact-plan.mjs') continue // Mapping rules are not runtime consumers.
    const text = readFileSync(join(root, file), 'utf8')
    for (const [, spec] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`]((?:@[\w.-]+\/)?[\w-]+)(?:\/[^'"`\s]*)?['"`]/g)) {
      const pkg = packages.get(spec)
      if (pkg && !file.startsWith(pkg + '/')) link('import:' + pkg, file)
    }
    // Relative imports, re-exports, static assets and literal repository paths.
    for (const [, ref] of text.matchAll(/['"`]((?:\.{1,2}\/|packages\/|skills\/|services\/)[\w./-]+)['"`?#]/g)) {
      const target = ref.startsWith('.') ? posix.join(posix.dirname(file), ref) : ref
      link(target, file)
      if (!posix.extname(target)) for (const suffix of ['.js', '.mjs', '.ts', '/index.js']) link(target + suffix, file)
    }
  }
  return impact(files, jobs, path => [...(reverse.get(path) || []), ...(reverse.get('import:' + path.split('/').slice(0, 2).join('/')) || [])])
}

// Heavy admissions are serialized by local-capacity. Only join an overlapping
// full run in this exact worktree. No shared cache between different installations.
export function batchReceipt (root, head, total, start = Date.now()) {
  const file = join(git(root, 'rev-parse', '--absolute-git-dir'), 'kybernos-full-run.json')
  const key = JSON.stringify([root, head, process.version, process.execPath, total])
  return {
    joined () {
      try {
        const r = JSON.parse(readFileSync(file, 'utf8'))
        return r.key === key && r.finished > start && r.finished <= Date.now() ? r : null
      } catch { return null }
    },
    record (result) {
      if (!total || result.total !== total || result.red.length || result.flaky.length || result.cached) return
      writeFileSync(file, JSON.stringify({ key, finished: Date.now(), skips: result.skips.size }), { mode: 0o600 })
    }
  }
}
