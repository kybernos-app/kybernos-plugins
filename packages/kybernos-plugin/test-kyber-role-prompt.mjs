import assert from 'node:assert/strict'
import { readRolePromptBlock } from './kyber-role-prompt.mjs'
const yml = ['id: t', 'roles:', '  - id: a', '    model: m', '    prompt: |', '      First line.', '', '      # Limits', '      - Never a firm price.', '    fallback: f', '  - id: b', "    prompt: 'one line'", 'workflow:', '  x: 1'].join('\n')
assert.equal(readRolePromptBlock(yml, 'a'), 'First line.\n\n# Limits\n- Never a firm price.')
assert.equal(readRolePromptBlock(yml, 'b'), null, 'not a literal block: the caller keeps its own check')
assert.equal(readRolePromptBlock(yml, 'zz'), null)
assert.equal(readRolePromptBlock('no roles', 'a'), null)
console.log('kyber-role-prompt: 4 checks green')
