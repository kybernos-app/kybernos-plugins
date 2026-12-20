import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'))
const text = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const exists = (rel) => existsSync(join(ROOT, rel))
const pkg = readJson('package.json')
const manifest = readJson('plugin.json')
const en = readJson('locale/en.json')
const fr = readJson('locale/fr.json')
const help = readJson('help.json')

assert.equal(pkg.name, '@local/kybernos-studio')
assert.equal(pkg.version, '0.3.0')
assert.equal(pkg.private, true)
assert.equal(pkg.type, 'module')
assert.equal(pkg.license, 'Apache-2.0')
assert.equal(pkg.main, 'index.js')
assert.equal(pkg.exports['.'], './index.js')
assert.equal(pkg.exports['./client'], './client.js')
assert.equal(pkg.exports['./cordis.patch.yml'], './cordis.patch.yml')
assert.equal(pkg.exports['./package.json'], './package.json')
assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
assert.equal(pkg.exports['./icon'], './docs/icon.svg')
assert.equal(pkg.exports['./timeline'], './core/timeline.mjs')
assert.equal(pkg.exports['./model'], './core/model.mjs')
assert.equal(pkg.exports['./plan'], './core/plan.mjs')
assert.equal(pkg.exports['./store'], './store.mjs')
assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(pkg.dsh.client.platform, 'web')
assert.equal(pkg.dsh.client.immediately, true)

const shipped = new Set(pkg.files)
for (const file of ['exports.mjs', 'render.mjs']) assert.ok(shipped.has(file) && exists(file))
assert.ok(shipped.has('serve-user-file.mjs') && exists('serve-user-file.mjs'))
for (const required of ['index.js', 'studio-host.mjs', 'session-guard.mjs', 'client.js', 'cordis.patch.yml', 'plugin.json', 'help.json', 'locale/*.json', 'docs', 'core', 'media.mjs', 'store.mjs', 'README.md']) {
  assert.ok(shipped.has(required), `package.json files must include ${required}`)
}
for (const script of ['test-timeline.mjs', 'test-store.mjs', 'test-random.mjs', 'test-contract.mjs', 'test-host.mjs', 'test-client.mjs']) {
  assert.ok(pkg.scripts.test.split('&&').map(s => s.trim()).includes(`node ${script}`), `npm test must run ${script}`)
}

assert.equal(manifest.contract, 1)
assert.equal(manifest.id, 'kybernos/studio')
assert.equal(manifest.kind, 'code')
assert.equal(manifest.version, '0.3.0')
assert.equal(manifest.version, pkg.version)
assert.equal(manifest.package, pkg.name)
assert.equal(manifest.entry.host, pkg.exports['.'].replace(/^\.\//, ''))
assert.equal(manifest.entry.client, pkg.exports['./client'].replace(/^\.\//, ''))
assert.equal(manifest.icon, 'studio')
assert.equal(manifest.family, 'create')
assert.deepEqual(manifest.name, { en: 'Studio', fr: 'Studio' })
for (const lang of ['en', 'fr']) {
  assert.ok(typeof manifest.description[lang] === 'string' && manifest.description[lang].length > 20 && manifest.description[lang].length <= 240)
}
assert.notEqual(manifest.description.en, manifest.description.fr)
assert.deepEqual(manifest.author, { id: 'kybernos', name: 'Kybernos' })
assert.equal(manifest.license, 'Apache-2.0')
assert.equal(manifest.pricing, 'free')
assert.deepEqual(manifest.requires, { kybernos: '>=0.1.0', plugins: { 'kybernos/core': '^1.0' } })
assert.deepEqual(manifest.permissions, [
  'ui.slot:main.kybernos-business',
  'host.routes:/kybernos-studio:write',
  'fs.read:dsh-home',
  'fs.write:dsh-home',
  'fs.read:workspace',
  'fs.write:workspace',
  'agent.tools',
  'agent.prompt',
  'exec:ffmpeg'
])
assert.deepEqual(manifest.claims, { routePrefixes: ['/kybernos-studio'] })
assert.ok(shipped.has('director') && exists('director/tool.mjs'))
assert.ok(pkg.scripts.test.includes('node test-director.mjs'))
assert.equal(manifest.help, 'help.json')
assert.deepEqual(manifest.suite, { default: 'off', stage: 'alpha' })

for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'help.json', 'plugin.json', 'store.mjs', 'studio-host.mjs', 'media.mjs', 'session-guard.mjs', 'docs/DETAIL.md', 'docs/icon.svg', 'locale/en.json', 'locale/fr.json', 'README.md']) {
  assert.ok(exists(file), `declared file is missing: ${file}`)
}

const patch = text('cordis.patch.yml')
assert.match(patch, /^- insert:\n    - id: kybernos-studio\n      name: '@local\/kybernos-studio'\s*$/m)
assert.ok(!patch.includes('@kybernos/studio-core'))
assert.ok(!JSON.stringify(pkg).includes('@kybernos/studio-core'))

for (const [lang, locale] of [['en', en], ['fr', fr]]) {
  assert.equal(locale.meta.title, 'Studio', `${lang} title`)
  assert.ok(typeof locale.meta.description === 'string' && locale.meta.description.length > 20, `${lang} description`)
  assert.equal(locale.meta.detail, 'docs/DETAIL.md', `${lang} detail`)
}
assert.notEqual(en.meta.description, fr.meta.description)
assert.ok(statSync(join(ROOT, 'docs/DETAIL.md')).size < 1024 * 1024)

const pair = (value, field, max) => {
  assert.ok(value && typeof value === 'object', `${field} must be an object`)
  for (const lang of ['en', 'fr']) {
    assert.ok(typeof value[lang] === 'string' && value[lang].trim().length > 0, `${field}.${lang} is empty`)
    assert.ok(value[lang].length <= max, `${field}.${lang} is longer than ${max}`)
    assert.ok(!/\b(slot|bundle|endpoint|DOM|webServer)\b/i.test(value[lang]), `${field}.${lang} uses implementation jargon`)
    assert.ok(!/\p{Extended_Pictographic}/u.test(value[lang]), `${field}.${lang} contains an emoji`)
  }
}
pair(help.what, 'help.what', 200)
assert.ok(Array.isArray(help.steps) && help.steps.length >= 2 && help.steps.length <= 4)
help.steps.forEach((step, i) => pair(step, `help.steps[${i}]`, 140))
pair(help.where, 'help.where', 120)
assert.equal(help.where.page, true)
pair(help.good, 'help.good', 220)
assert.deepEqual(Object.keys(help).sort(), ['good', 'steps', 'what', 'where'])
assert.ok(JSON.stringify(help).match(/Studio/))
assert.notEqual(help.what.en, help.what.fr)
assert.notEqual(help.good.en, help.good.fr)

const iconFile = 'docs/icon.svg'
const icon = text(iconFile)
const iconSize = statSync(join(ROOT, iconFile)).size
assert.ok(iconSize > 200 && iconSize <= 256 * 1024, 'icon must be non-empty and at most 256 KiB')
assert.match(icon, /^<svg\b[^>]*\bwidth="36"[^>]*\bheight="36"[^>]*\bviewBox="0 0 36 36"/)
assert.ok(icon.trimEnd().endsWith('</svg>'))
assert.match(icon, /<path\b/)
assert.ok(!/<(?:script|style|image|foreignObject|animate\w*|set|text)\b/i.test(icon), 'icon must be static local geometry')
assert.ok(!/\bon[a-z]+\s*=/i.test(icon), 'icon must not contain event handlers')
assert.ok(!/\b(?:href|src)\s*=\s*["'](?:https?:|data:|\/\/)/i.test(icon), 'icon must not reference external or data resources')
const ids = [...icon.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])
assert.equal(new Set(ids).size, ids.length, 'icon ids must be unique')
for (const m of icon.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(m[1]), `missing local paint ${m[1]}`)
for (const m of icon.matchAll(/clip-path="url\(#([^)]+)\)"/g)) assert.ok(ids.includes(m[1]), `missing local clip ${m[1]}`)

console.log('Studio contract: manifests, locale metadata, help card, clapperboard icon and packaging lists passed')
