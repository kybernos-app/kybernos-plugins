// Recette continue — test packs are versioned repository files, never records.
// A pack names a lane, the product paths whose changes touch it, and the deterministic scripts that prove it.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

export const PACK_MARK = 'recette-pack:'
export const CASE_SOURCE = 'recette-continue'
export const RUNTIMES = ['node']
export const SEVERITIES = ['p1', 'p2', 'p3', 'p4']
export const LEVELS = ['smoke', 'critical', 'journey', 'deep']

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (message) => { throw new Error('recette pack: ' + message) }

/** A bilingual label as a plain string. */
export function labelOf (value, lang = 'fr') {
  if (typeof value === 'string') return value
  if (!plain(value)) return ''
  return String(value[lang] || value.fr || value.en || '')
}

/** Every pack under `dir`, validated and sorted by lane then id. */
export function loadPacks (repo, dir = join(repo, 'scripts', 'recette', 'packs')) {
  let names = []
  try { names = readdirSync(dir).filter((n) => n.endsWith('.json')).sort() } catch { fail('no packs folder at ' + dir) }
  if (names.length === 0) fail('no pack file in ' + dir)
  const seenId = new Set()
  const seenRef = new Set()
  const packs = names.map((name) => {
    let raw
    try { raw = JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch (e) { fail(name + ': invalid JSON (' + e.message + ')') }
    if (!plain(raw)) fail(name + ': a pack is an object')
    if (typeof raw.id !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(raw.id)) fail(name + ': bad id')
    if (seenId.has(raw.id)) fail(name + ': duplicate pack id ' + raw.id)
    seenId.add(raw.id)
    if (!Number.isInteger(raw.lane) || raw.lane < 1 || raw.lane > 4) fail(name + ': lane is 1..4')
    if (!plain(raw.title) || !raw.title.en || !raw.title.fr) fail(name + ': a bilingual title is required')
    if (!Array.isArray(raw.patterns) || raw.patterns.length === 0) fail(name + ': patterns are required')
    for (const p of raw.patterns) {
      if (typeof p !== 'string' || p.trim() === '' || p.startsWith('/') || p.includes('..')) fail(name + ': bad pattern ' + String(p))
    }
    if (!Array.isArray(raw.cases) || raw.cases.length === 0) fail(name + ': cases are required')
    const cases = raw.cases.map((c, i) => {
      if (!plain(c)) fail(name + ': case ' + i + ' is not an object')
      if (typeof c.ref !== 'string' || !/^REC-[A-Z0-9-]+$/.test(c.ref)) fail(name + ': bad case ref ' + String(c.ref))
      if (seenRef.has(c.ref)) fail(name + ': duplicate case ref ' + c.ref)
      seenRef.add(c.ref)
      if (!plain(c.title) || !c.title.en || !c.title.fr) fail(name + '/' + c.ref + ': bilingual title required')
      if (typeof c.script !== 'string' || c.script === '' || isAbsolute(c.script) || c.script.includes('..')) fail(name + '/' + c.ref + ': script must be a relative path')
      const runtime = c.runtime === undefined ? 'node' : c.runtime
      if (!RUNTIMES.includes(runtime)) fail(name + '/' + c.ref + ': unsupported runtime ' + String(runtime))
      const severity = c.severity === undefined ? 'p2' : c.severity
      if (!SEVERITIES.includes(severity)) fail(name + '/' + c.ref + ': bad severity')
      const level = c.level === undefined ? 'critical' : c.level
      if (!LEVELS.includes(level)) fail(name + '/' + c.ref + ': bad level')
      const timeoutSec = c.timeoutSec === undefined ? 90 : c.timeoutSec
      if (!Number.isFinite(timeoutSec) || timeoutSec < 1 || timeoutSec > 600) fail(name + '/' + c.ref + ': timeoutSec is 1..600')
      const script = resolve(repo, c.script)
      const rel = relative(repo, script)
      if (rel === '' || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel)) fail(name + '/' + c.ref + ': script leaves the repository')
      let st = null
      try { st = statSync(script) } catch { /* missing */ }
      if (st === null || !st.isFile()) fail(name + '/' + c.ref + ': no script at ' + c.script)
      return { ref: c.ref, title: c.title, script: c.script, runtime, severity, level, timeoutSec, position: i + 1 }
    })
    return { id: raw.id, lane: raw.lane, title: raw.title, summary: raw.summary || null, patterns: raw.patterns, cases, file: name }
  })
  return packs.sort((a, b) => a.lane - b.lane || a.id.localeCompare(b.id))
}

/** The scenario title a pack is known by in ALM. */
export const scenarioTitle = (id) => 'Recette continue · ' + id
