// Temporary integration probe only. No listener, session token, SSH access or filesystem delivery.
import { Socket } from 'node:net'
import { createInterface } from 'node:readline'
import { mountBusinessReport, reportName } from './business-report.mjs'
export const name = 'business-report-acceptance'
export const inject = ['agents','tools']
export function apply(ctx) {
  const pipe = new Socket({fd:Number(process.env.KB_TEST_FD),readable:true,writable:true})
  const lines=createInterface({input:pipe})[Symbol.asyncIterator]()
  const send = data => pipe.write(JSON.stringify(data)+'\n')
  const read = async () => JSON.parse((await lines.next()).value)
  const bound=new WeakSet()
  let busy=false
  ctx.provide('businessReports',{
    async prepare(agent,signal) {
      if(!bound.has(agent) || busy || signal?.aborted) return false
      busy=true
      try {
        send({type:'prepare',session:agent.session.id})
        const answer=await read()
        return answer.ready===true && !signal?.aborted
      } finally {busy=false}
    },
  })
  mountBusinessReport(ctx)
  async function probe() {
    send({type:'host'})
    const {session,other}=await read()
    const agent=ctx.agents.get(session)
    const stranger=ctx.agents.get(other)
    if(!agent || !stranger || agent===stranger) return send({type:'missing-agent'})
    bound.add(agent)
    const tool=ctx.tools.get(reportName,agent)
    if(!tool || !ctx.tools.getAll(agent).some(t=>t.name===reportName)) return send({type:'not-registered'})
    const signal=new AbortController().signal
    const bad=await tool.execute({user:'forbidden'},{agent,signal})
    const cross=await tool.execute({},{agent:stranger,signal})
    const cancelled=await tool.execute({},{agent,signal:AbortSignal.abort()})
    if(bad.ready || cross.ready || cancelled.ready) return send({type:'unexpected-allow'})
    const result=await tool.execute({},{agent,signal})
    send({type:'result',ready:result.ready,keys:Object.keys(result)})
  }
  probe().catch(()=>send({type:'probe-error'}))
}
