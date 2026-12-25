// Disposable DSH host. Only the authenticated gateway can bind one agent.
import { Socket } from 'node:net'
import { createInterface } from 'node:readline'
import { mountBusinessReport, reportName } from './business-report.mjs'

export const name = 'business-signed-chat'
export const inject = ['agents','tools']

export function apply(ctx) {
  const pipe = new Socket({ fd: Number(process.env.KB_TEST_FD), readable: true, writable: true })
  const lines = createInterface({ input: pipe })[Symbol.asyncIterator]()
  const send = value => pipe.write(JSON.stringify(value) + '\n')
  const read = async () => JSON.parse((await lines.next()).value)
  let bound, definition, requested = false, delivered = false, done = false
  let answer = '', calls = 0, results = 0, messages = 0
  ctx.tools.guard(exec => bound && exec.agent === bound && exec.toolStep && !exec.parent &&
    exec.definition === definition && !requested && !done
    ? undefined : 'Unavailable in Business chat')
  ctx.provide('businessReports', {
    async prepare(agent, signal) {
      if (!bound || bound !== agent || requested || done || signal?.aborted) return false
      requested = true
      send({ type: 'prepare', session: agent.session.id })
      const reply = await read()
      delivered = !signal?.aborted && reply.ready === true && !done
      return delivered
    },
  })
  mountBusinessReport(ctx)
  ctx.on('session/event', (session, event) => {
    if (!bound || session !== bound.session || done) return
    if (event.type === 'assistant/message') {
      messages++
      const blocks = event.data.message.content
      calls += blocks.filter(b => b.type.startsWith('tool')).length
      if (delivered) answer = blocks.filter(b => b.type === 'text').map(b => b.text).join('').trim()
    }
    if (event.type === 'tool/result') results++
    if (event.type === 'turn/end') {
      done = true
      // Only a short message may reach the human; never export the raw log.
      const safe = /^[\p{L}\p{M} .,!?‘’'\-]{1,200}$/u.test(answer)
      send({type:'end', messages, calls, results, delivered, answer:safe ? answer : ''})
    }
  })
  async function bind() {
    send({type:'host'})
    const {session} = await read()
    const agent = ctx.agents.get(session)
    if (!agent) throw new Error('Missing agent')
    agent.ctx.tools.restrict({allow:[reportName]})
    definition = ctx.tools.get(reportName, agent)
    const visible = ctx.tools.getAll(agent)
    if (!definition || visible.length !== 1 || visible[0].name !== reportName) {
      send({type:'scope-error',count:visible.length})
      return
    }
    bound = agent
    send({type:'bound'})
  }
  bind().catch(() => send({type:'binding-failed'}))
}
