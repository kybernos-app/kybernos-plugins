// Disposable acceptance fixture only. Receive the three local ports on stdin;
// the gate reads only credentials created under this test's temporary root.
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { loadConfig } from '../packages/kybernos-gate/core/config.mjs'
import { readDshSecret } from '../packages/kybernos-gate/core/dsh-session.mjs'
import { createGate } from '../packages/kybernos-gate/core/server.mjs'
import { localShares } from './member_shares.mjs'
import { memberStore } from './member_store.mjs'

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
const { controller, members, workspace, create, machine } = JSON.parse((await lines.next()).value)
if (!Number.isInteger(controller) || controller < 1024 || controller > 65535 || members.length !== 3) throw new Error('Invalid local fixture')
const config = await loadConfig({
  DSH_HOME: process.cwd(), KYBERNOS_GATE_PORT: '0', KYBERNOS_GATE_HOST: '127.0.0.1',
  KYBERNOS_GATE_TICKET_URL: `http://127.0.0.1:${controller}/v1/computer/tickets/redeem`,
  KYBERNOS_GATE_TICKET_TOKEN: machine ?? randomBytes(32).toString('base64url')
})
const store = memberStore(process.cwd(), workspace, create)
const gate = createGate(config, {
  log: () => {},
  shares: localShares(members.map(m => m.localHost ?? '127.0.0.1'), store),
  members: members.map(({ person, port, localHost }, i) => ({
    person, port, localHost, secret: readDshSecret(join(process.cwd(), '..', `member-${i}`, 'state'))
  }))
})
try {
  const { port } = await gate.listen()
  console.log(port)
  await lines.next()
} finally { await gate.close(); store.close() }
