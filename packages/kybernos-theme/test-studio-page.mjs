import assert from 'node:assert/strict'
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
console.log('Theme studio: embedded assets, isolation and editor script OK')
