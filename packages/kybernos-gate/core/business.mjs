// Trusted image adapter only. No process environment, browser headers or profile files as inputs.
import { randomBytes } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { loadConfig } from './config.mjs'
import { createGate } from './server.mjs'

const root = '/run/kybernos-business'
const uid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u
const valid = id => typeof id === 'string' && uid.test(id) && /[1-9a-f]/u.test(id)
const refuse = () => { throw new Error('Invalid Business guest binding') }

// KIM dev only. The operator must also isolate the bridge and restrict ingress to Caddy.
export async function guestOptions ({ computer, publicHost, address, machine, routes }) {
  if (!valid(computer) || publicHost !== `${computer}.kim.dev.kybernos.dev` ||
      typeof address !== 'string' || !isIPv4(address) || !address.startsWith('10.88.0.') ||
      ['0', '1', '255'].includes(address.split('.')[3]) ||
      typeof machine !== 'string' || !/^kyd_[A-Za-z0-9_-]{43}$/u.test(machine) ||
      !Array.isArray(routes) || routes.length !== 3) refuse()
  const members = routes.map(({ person, socketPath, secret }) => {
    if (!valid(person) || person === computer || socketPath !== `${root}/${person}.sock` ||
        !Buffer.isBuffer(secret) || secret.length !== 32) refuse()
    return { person, socketPath, secret: Buffer.from(secret) }
  })
  if (new Set(members.map(m => m.person)).size !== 3 ||
      members.some((m, i) => members.slice(0, i).some(other => other.secret.equals(m.secret)))) refuse()
  const config = await loadConfig({
    DSH_HOME: root, KYBERNOS_GATE_HOST: address, KYBERNOS_GATE_PORT: '3080',
    KYBERNOS_GATE_SECRET: randomBytes(32).toString('base64url'), KYBERNOS_GATE_TRUST_PROXY: '1',
    KYBERNOS_GATE_TICKET_URL: 'https://kybernos-dev-server.fly.dev/v1/computer/tickets/redeem',
    KYBERNOS_GATE_TICKET_TOKEN: machine, KYBERNOS_GATE_SESSION_DAYS: '1'
  })
  return { config, options: { members, ingress: { host: publicHost, peer: '10.88.0.1' }, log: () => {} } }
}

export async function guestGate (binding) {
  if (process.platform !== 'linux' || process.geteuid() !== 0) refuse()
  const { config, options } = await guestOptions(binding)
  return createGate(config, options)
}
