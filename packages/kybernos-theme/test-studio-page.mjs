import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'
import { studioPage } from './studio-page.mjs'

// Exercise the exact concatenation served to the sandbox, not standalone files.
const { body, icons } = studioPage()
assert.match(body, /default-src 'none'/)
assert.match(body, /base-uri 'none'; form-action 'none'/)
assert.match(body, /font\/woff2;base64,d09GMg/)
assert.equal(Object.keys(icons).length, 122)
assert.ok(Object.values(icons).every(svg => svg.startsWith('<svg') && !/<script|onload=/i.test(svg)))
const scripts = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)]
assert.equal(scripts.length, 1)
new Script(scripts[0][1])
assert.match(body, /event.source !== parent/)
assert.match(body, /studioPort\.postMessage/)
assert.doesNotMatch(body, /\$\('#drawer'\)|\bcovers\[k\]/)
assert.match(body, /min-width:\s*981px/)
assert.doesNotMatch(body, /sendStudio\([^)]*'advanced'/)
assert.match(body, /if\(k==='advanced'\)\{\s*mobileEditor=true;pane='accent'/)
// The same page in English (recette 2026-12-22, R22-62): it opens in every language, so it may not speak French to an English reader.
const read = (name) => JSON.parse(readFileSync(new URL('./studio/' + name, import.meta.url), 'utf8'))
const fr = read('fr.json')
const en = read('en.json')
const english = studioPage('en').body
assert.match(english, /^<!doctype html><html lang="en">/)
assert.match(body, /^<!doctype html><html lang="fr">/)
new Script([...english.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1])
const code = ['unified', 'polish', 'custom', 'picker', 'order', 'app', 'presets', 'embed'].map((name) => readFileSync(new URL('./studio/' + name + '.js', import.meta.url), 'utf8')).join('\n')
const table = code.slice(code.indexOf('var FR = {'), code.indexOf('  };', code.indexOf('var FR = {')))
const used = new Set([...code.replace(table, '').matchAll(/studioFr\.(\w+)/g)].map((m) => m[1]))
assert.deepEqual([...used].filter((key) => typeof fr[key] !== 'string' || typeof en[key] !== 'string'), [], 'every text of the page exists in both languages')
assert.deepEqual(Object.keys(en).filter((key) => !(key in fr)), [])
assert.deepEqual(Object.entries(en).filter(([, text]) => /[àâçéèêëîïôûùœ«»]/i.test(text)).map(([key]) => key), [], 'no French left in the English texts')
assert.deepEqual([...code.replace(table, '').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').matchAll(/['"`>][^'"`<>\n]*[àâçéèêëîïôûùœ«»][^'"`<>\n]*['"`<]/gi)].map((m) => m[0]).filter((text) => !/œ\/g/.test(text)), [], 'no accented text written in the code instead of the two files')
// The module fields (2026-12-27): their own section, both looks in the preview, and a theme saved before them is read, not refused.
const unified = readFileSync(new URL('./studio/unified.js', import.meta.url), 'utf8')
const extra = new Function(unified.slice(0, unified.indexOf('const safe=')) + '\nreturn {defaults,validExtra}')()
const older = extra.defaults()
delete older.fields
assert.equal(extra.validExtra(older), true)
assert.equal(older.fields, 0)
assert.equal(extra.validExtra({ ...extra.defaults(), fields: 2 }), false)
assert.match(body, /fields:\['Contact',studioFr\.fields_1\]/)
assert.match(body, /\.fields8\.isBlocks/)
const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
assert.match(client, /patch\.fields = look\.fields === 1 \? 'blocks' : 'lines'/)
assert.match(client, /fields:st\.fields==='blocks'\?1:0/)
console.log('Theme studio: embedded assets, isolation and editor script OK')
