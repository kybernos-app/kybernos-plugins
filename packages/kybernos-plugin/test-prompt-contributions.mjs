/**
 * Every `systemPrompt.context({...})` and `systemPrompt.section({...})` of the bundles gives the engine a `text`.
 *
 * Why: the engine reads `entry.text` and nothing else. A registration written `content: () => X` (three of them were, 2026-12-01: CRM, Assets, pinned apps)
 * boots without a word, then every turn of every chat dies BEFORE its first step with « Cannot read properties of undefined (reading 'indexOf') »
 * (`interpolate()` of dsh-system-prompt reads `text.indexOf`). A turn storm followed on 2026-12-03 once that code was promoted.
 *
 * Static, no engine: the source of every non-test file is scanned. An OPTIONAL pass runs the engine's own renderer on a registration that has no `text`
 * and proves it throws that exact message (`--engine <…/dsh-system-prompt/lib/index.js>` or KYBERNOS_SYSTEM_PROMPT_INDEX); not played otherwise.
 *
 *   node packages/kybernos-plugin/test-prompt-contributions.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
let passed = 0
const check = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name) } catch (e) { console.error('  ✗ ' + name + '\n    ' + (e && e.message)); process.exitCode = 1 } }

const sources = []
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p)
    else if (/\.(mjs|js)$/.test(name) && !/^test[-.]/.test(name) && !/\.test\.(mjs|js)$/.test(name)) sources.push(p)
  }
}
walk(root)

/** The text of the object literal handed to `systemPrompt.<kind>(` at `open` (the index of its `(`), or null. */
const argumentAt = (src, open) => {
  let depth = 0
  for (let i = open; i < src.length; i++) {
    const c = src[i]
    if (c === '(' || c === '{' || c === '[') depth++
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(open + 1, i) }
  }
  return null
}

const calls = []
for (const file of sources) {
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/systemPrompt\??\.(context|section)\(\s*(?=\{)/g)) {
    const arg = argumentAt(src, src.indexOf('(', m.index))
    if (arg !== null) calls.push({ file: relative(root, file), kind: m[1], arg, line: src.slice(0, m.index).split('\n').length })
  }
}

check('the scan finds the registrations (it is not looking at nothing)', () => {
  assert.ok(calls.length >= 8, 'found only ' + calls.length)
})

check('every registration has a `text` (the engine reads nothing else)', () => {
  // `text: …`, a method `text(…) {`, or the shorthand `{ …, text }` / `{ …, text, … }`.
  const bad = calls.filter((c) => !/(^|[\s,{])text\s*[:(]/.test(c.arg) && !/(^|[\s,{])text\s*(,|\}|$)/.test(c.arg))
  assert.deepEqual(bad.map((c) => c.file + ':' + c.line + ' (' + c.kind + ')'), [])
})

check('no registration uses `content:` as its text', () => {
  const bad = calls.filter((c) => /(^|[\s,{])content\s*:/.test(c.arg))
  assert.deepEqual(bad.map((c) => c.file + ':' + c.line), [])
})

// ═══ the engine's own renderer (optional) ═══
const engine = (() => { const i = process.argv.indexOf('--engine'); return i >= 0 ? process.argv[i + 1] : process.env.KYBERNOS_SYSTEM_PROMPT_INDEX })()
if (engine === undefined || !existsSync(engine)) {
  console.log('  · not played — pass --engine <…/dsh-system-prompt/lib/index.js> (or KYBERNOS_SYSTEM_PROMPT_INDEX)')
} else {
  const { renderContextSections } = await import(pathToFileURL(engine).href)
  const resolve = (entry) => ({ name: entry.name, text: typeof entry.text === 'function' ? entry.text({}) : entry.text })
  check('engine: a registration with `text` renders', () => {
    const out = renderContextSections({ contexts: [resolve({ name: 'x', interpolate: false, text: () => 'hello' })], variables: {} })
    assert.equal(out[0].text, 'hello')
  })
  check('engine: a registration with `content` only is the reported TypeError', () => {
    assert.throws(() => renderContextSections({ contexts: [resolve({ name: 'x', content: () => 'hello' })], variables: {} }), /reading 'indexOf'/)
  })
}

console.log(passed + ' passed' + (process.exitCode ? ', FAILED' : ''))
