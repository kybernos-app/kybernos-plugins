// Private lockstep protocol. The parent owns deadlines and closes stdin to stop.
import { guestGate } from './business.mjs'

function requireFrame (ok) {
  if (!ok) throw new Error('Invalid supervisor channel')
}

async function * frames (input) {
  let line = ''
  let limit = 4095
  for await (const chunk of input) {
    for (const byte of chunk) {
      if (byte === 10) {
        requireFrame(line.length > 0)
        yield line
        line = ''
        limit = 43
      } else {
        requireFrame(byte >= 32 && byte <= 126 && line.length < limit)
        line += String.fromCharCode(byte)
      }
    }
  }
  requireFrame(!line)
}

function decode (line) {
  const binding = JSON.parse(line)
  requireFrame(Array.isArray(binding?.routes) && binding.routes.length === 3)
  for (const route of binding.routes) {
    requireFrame(typeof route?.secret === 'string' && /^[a-f0-9]{64}$/u.test(route.secret))
    route.secret = Buffer.from(route.secret, 'hex')
  }
  return binding
}

export async function control (input, output, start = guestGate) {
  let gate, address, people
  const check = () => {
    const bound = gate.server.address()
    requireFrame(gate.server.listening && bound?.address === address && bound.port === 3080)
  }
  const reply = text => new Promise((resolve, reject) => {
    output.write(text + '\n', error => error ? reject(error) : resolve())
  })
  try {
    for await (const line of frames(input)) {
      if (!gate) {
        const binding = decode(line)
        address = binding.address
        people = new Set(binding.routes.map(route => route.person))
        gate = await start(binding)
        await gate.listen()
        check()
        await reply('ready 3080')
      } else if (line === 'ping') {
        check()
        await reply('pong')
      } else {
        const person = line.slice(7)
        requireFrame(line.startsWith('retire ') && people.has(person))
        gate.retire(person)
        check()
        await reply(`retired ${person}`)
      }
    }
    requireFrame(gate)
  } finally {
    if (gate) await gate.close()
  }
}
