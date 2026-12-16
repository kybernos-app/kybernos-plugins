import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const part = name => readFileSync(new URL('../../sources/kybernos-plugin-client/' + name + '.js', import.meta.url), 'utf8')
const catalog = part('26-chat-header-tools').split('// <equipe-tree:begin>')[1].split('\n').slice(1).join('\n').split('const kbEquipeTimeOf')[0]
const panel = part('25-settings-fullscreen').split('// <session-connectors:begin>')[1].split('\n').slice(1).join('\n').split('// <session-connectors:end>')[0]
const rows = new Function(catalog + panel + '\nreturn kbConnectorRows')()
const key = 'kybernos.connectors'
const calls = [{ slug: 'github', count: 1, status: 'called' }]
const state = {
  byId: { chat: { projectionValues: { [key]: calls, subagentCatalog: [{ id: 'a', name: 'Lead' }, { id: 'other', mode: 'external' }] } }, other: { projectionValues: { [key]: calls } } },
  projectionsBySession: { a: { values: { [key]: calls, subagentCatalog: { entries: [{ id: 'b', name: 'Design' }] } } }, b: { values: { [key]: [{ ...calls[0], slug: 'figma' }], subagentCatalog: [{ id: 'a' }] } } }
}
assert.deepEqual(rows(state, 'unrelated'), [])
assert.deepEqual(rows(state, 'chat').map(([slug, agents]) => [slug, agents.map(a => a.id)]), [['github', ['chat', 'a']], ['figma', ['b']]])
assert.equal(rows(state, 'chat')[1][1][0].name, 'Design')
console.log('Session connector panel: real projected rows only, nested, distinct, isolated, cycle-safe')
