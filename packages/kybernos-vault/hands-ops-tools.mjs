// kybernos-vault — Hands operations behind the tools the model can call (`vault_http`, `vault_run`). The secret is read, used and masked INSIDE Hands: the host and the
// model only ever receive the masked result. Owned by the « tools » lot-3 work.
//
//   http { entryId, useId, request: { method, url, headers?, body? }, inject: { where: 'header'|'query'|'body', name, template? } }
//        -> { status, headers, body (masked, capped), truncated }
//   run  { entryId, useId, argv: [string], env: { NAME: 'field of the entry' }, cwd?, timeoutMs? }
//        -> { exitCode, stdout (masked, capped), stderr (masked, capped), timedOut }
//
// Both claim `useId` in the one-use ledger first (`ctx.uses()`), refuse an origin that does not match the entry, and never replay.
export const TOOL_OPS = ['http', 'run']

const notYet = (name) => async () => { const e = new Error('« ' + name + ' » is not built yet.'); e.code = 'not_implemented'; throw e }

export function makeToolOps (ctx) {
  return { http: notYet('http'), run: notYet('run') }
}
