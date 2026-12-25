// Loopback pilot only. The supervisor owns stdin; EOF also shuts Gate down.
import { createInterface } from 'node:readline'
import { randomBytes } from 'node:crypto'
import { loadConfig } from '../packages/kybernos-gate/core/config.mjs'
import { createGate } from '../packages/kybernos-gate/core/server.mjs'

async function run () {
  const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
  const { controller, machine, routes } = JSON.parse((await lines.next()).value)
  if (!Number.isInteger(controller) || controller < 1024 || controller > 65535 || routes.length !== 3) throw Error()
  const members = routes.map(({ person, socketPath, secret }) => {
    if (typeof socketPath !== 'string' || !/^[0-9a-f]{64}$/u.test(secret)) throw Error()
    return { person, socketPath, secret: Buffer.from(secret, 'hex') }
  })
  const config = await loadConfig({
    DSH_HOME: process.cwd(), KYBERNOS_GATE_PORT: '0', KYBERNOS_GATE_HOST: '127.0.0.1',
    KYBERNOS_GATE_SECRET: randomBytes(32).toString('base64url'),
    KYBERNOS_GATE_TICKET_URL: `http://127.0.0.1:${controller}/v1/computer/tickets/redeem`,
    KYBERNOS_GATE_TICKET_TOKEN: machine
  })
  const gate = createGate(config, { members, log: () => {} })
  try {
    const { port } = await gate.listen()
    console.log(port)
    for await (const person of lines) {
      gate.retire(person)
      console.log('retired')
    }
  } finally { await gate.close() }
}

run().catch(() => { process.stdin.destroy(); process.exitCode = 1 })
