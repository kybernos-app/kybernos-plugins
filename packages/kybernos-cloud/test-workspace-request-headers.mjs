import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mountWorkspaceRequestHeaders } from './workspace-request-headers.mjs'
import { reconcileWorkspaceCharges } from '../kybernos-usage/workspace-charges.mjs'

test('the prepared call, not the current workspace, determines the receipt association', t => {
  const home = mkdtempSync(join(tmpdir(), 'workspace-request-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const account = '720c8cb8-a4a0-4ecf-8292-37b4cbd9bac1'
  const baseURL = 'https://models.example.invalid/v1'
  const request = { sessionId: 'session-one', provider: 'kybernos', model: 'standard', baseURL }
  const spaces = [{ id: 'one', sessionIds: [] }, { id: 'two', sessionIds: [request.sessionId] }]
  let handler
  const store = mountWorkspaceRequestHeaders({
    get: key => key === 'workspaceRegistry' ? { list: () => spaces } : null,
    effect: f => f(),
    on: (name, f, opts) => {
      assert.equal(name, 'llm-pi-ai/request-headers'); assert.equal(opts.prepend, true); handler = f
    }
  }, { home, expectedBaseURL: () => baseURL })
  const prepared = () => new Headers({ 'x-kybernos-workspace': account, 'x-existing': 'kept' })
  assert.throws(() => handler(request, new Headers(), () => { throw Error('refused') }), /refused/)
  const startMs = Date.now() - 1000
  const sent = handler(request, new Headers(), prepared)
  assert.equal(sent.get('x-existing'), 'kept')
  const requestId = sent.get('x-request-id')
  assert.match(requestId, /^[A-Za-z0-9._-]{8,128}$/)
  assert.deepEqual([...sent.keys()].sort(), ['x-existing', 'x-kybernos-workspace', 'x-request-id'])
  spaces[0].sessionIds.push(request.sessionId)
  assert.equal(handler(request, new Headers(), prepared).has('x-request-id'), false)
  const endMs = Date.now() + 1000
  const attributions = store.list(account, startMs, endMs)
  assert.equal(attributions.length, 1)
  assert.equal(attributions[0].requestId, requestId)
  assert.equal(attributions[0].workspaceId, 'two')
  const window = { billingAccountId: account, id: 'fixture', startMs, endMs, planAllowanceNano: '1000000' }
  const pending = reconcileWorkspaceCharges({ window, attributions, receipts: [] })
  assert.equal(pending.workspaces[0].plan, null)
  const receipts = [{ requestId, occurredAt: startMs + 1, billingAccountId: account, windowId: window.id, kind: 'server_billing', amountNano: '125000' }]
  const result = reconcileWorkspaceCharges({ window, attributions, receipts })
  assert.deepEqual(result.workspaces[0].plan.percent, { numerator: '25', denominator: '2' })
})
