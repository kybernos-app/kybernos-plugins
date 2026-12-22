// The agent names the product, not the engine (R22-52).
//   node packages/kybernos-hub/test-identity.mjs
import assert from 'node:assert/strict'
import { identitySection, offModulesText } from './index.js'

const asked = []
const section = identitySection({ getSectionOrder: (name) => { asked.push(name); return 100 } })
assert.equal(section.name, 'harness:identity', "the engine's own section, so it is replaced and not said twice")
assert.deepEqual([asked, section.order], [['HARNESS_IDENTITY'], 100], 'at the place the engine gave it')
assert.match(section.text, /Kybernos/)
assert.doesNotMatch(section.text, /DeepSeek|Harness/)
console.log('✓ the agent says Kybernos, at the place of the engine\'s own sentence')

// R22-57: the modules that are off are named with the place to switch them on; the core, what is on and what is in development are not.
const m = (titre, o) => ({ titre, nom: '@local/' + titre, socle: false, voulu: true, promesse: { en: titre + ' does it.' }, ...o })
const text = offModulesText({ modules: [m('Slides', { voulu: false }), m('Tables', {}), m('Cut', {}), m('Lab', { voulu: false, experimental: true }), m('Core', { voulu: false, socle: true })], coupes: ['@local/Cut'] })
assert.match(text, /- Slides: Slides does it\.\n- Cut: Cut does it\./)
assert.doesNotMatch(text, /Tables|Lab|Core/)
assert.match(text, /Settings › Kybernos Suite/)
assert.equal(offModulesText({ modules: [m('Tables', {})], coupes: [] }), '')
// what the profile loads wins over what was wished
assert.match(offModulesText({ modules: [m('Tables', {}), m('Slides', {})], coupes: [], profilBundles: [{ name: '@local/Tables', enabled: true }, { name: '@local/Slides', enabled: false }] }), /here:\n- Slides: [^\n]*\nWhen/)
console.log('✓ the modules that are off are told, with where to switch them on')
