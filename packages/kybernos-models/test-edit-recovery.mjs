import assert from 'node:assert/strict'
import test from 'node:test'
import { mountContext } from './agy-context.mjs'
import { agyTurn, claudeTurn } from './claude-tools.mjs'

for (const [provider, turn] of [['agy-local', agyTurn], ['claude-local', claudeTurn]]) {
  test(`${provider}: only attributed edit mismatches keep tools`, async () => {
    const hooks = new Map()
    const detach = mountContext({ on (name, fn) { hooks.set(name, fn); return () => hooks.delete(name) } })
    const id = 'kb_' + 'a'.repeat(32)
    const result = { role: 'tool', source: { kind: 'tool', callId: id }, toolCallId: id, isError: true,
      content: [{ type: 'text', text: 'Error: old_string was not found in "a"' }] }
    const send = (code, name = 'FsError') => hooks.get('session/event')({ id: 'one' }, {
      type: 'tool/result', data: { message: result, error: { name, code } }
    })
    async function run (sessionId = 'one', name = 'edit') {
      const options = { provider, model: 'test', sessionId, tools: [{ name: 'read' }, { name: 'edit' }], messages: [
        { role: 'system', source: { kind: 'system-prompt' }, content: [] },
        { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Fix a' }] },
        { role: 'assistant', source: { kind: 'model', provider }, content: [{ type: 'tool-call', id, name, arguments: '{}' }] }, result
      ] }
      const stream = hooks.get('llm/stream')(options, async function * () { yield await turn(options) })
      return (await Array.fromAsync(stream))[0]
    }
    assert.equal((await run()).parse, undefined)
    for (const code of ['FS_EDIT_NOT_FOUND', 'FS_AMBIGUOUS_EDIT']) {
      send(code)
      const next = await run()
      assert.equal(typeof next.parse, 'function')
      assert.match(next.prompt[0].text, /Reread the file/)
      assert.equal((await run('other')).parse, undefined)
      assert.equal((await run('one', 'write')).parse, undefined)
      hooks.get('session/event')({ id: 'one' }, { type: 'turn/end' })
      assert.equal((await run()).parse, undefined)
    }
    send('FS_EDIT_NOT_FOUND', 'ApprovalError')
    assert.equal((await run()).parse, undefined)
    send('FS_EDIT_NOT_FOUND')
    send('FS_SANDBOX_DENIED')
    assert.equal((await run()).parse, undefined)
    detach()
    assert.equal(hooks.size, 0)
  })
}
