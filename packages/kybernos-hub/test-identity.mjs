// The agent names the product, not the engine (R22-52).
//   node packages/kybernos-hub/test-identity.mjs
import assert from 'node:assert/strict'
import { identitySection } from './index.js'

const asked = []
const section = identitySection({ getSectionOrder: (name) => { asked.push(name); return 100 } })
assert.equal(section.name, 'harness:identity', "the engine's own section, so it is replaced and not said twice")
assert.deepEqual([asked, section.order], [['HARNESS_IDENTITY'], 100], 'at the place the engine gave it')
assert.match(section.text, /Kybernos/)
assert.doesNotMatch(section.text, /DeepSeek|Harness/)
console.log('✓ the agent says Kybernos, at the place of the engine\'s own sentence')
