// Exercise the installed DSH tool bridge over a private disposable stdio transport.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
const [runtime,repo,mode,python,scenario='--regression'] = process.argv.slice(2)
assert(['--regression','--member','--chat-demo'].includes(scenario))
assert(['--docker','--incus-beta'].includes(mode) && python?.startsWith('/'))
const require = createRequire(resolve(runtime,'package.json'))
const {Client}=require('@modelcontextprotocol/client')
const {StdioClientTransport}=require('@modelcontextprotocol/client/stdio')
const {createMcpToolDefinition}=await import(require.resolve('@deepseek-ai/dsh-mcp-client'))
const env={PATH:process.env.PATH,HOME:process.env.HOME}
if(mode==='--incus-beta') for(const key of ['KIM_BETA_IPV4','KIM_BETA_SSH_DIR']) {
  assert(process.env[key]); env[key]=process.env[key]
}
const transport=new StdioClientTransport({command:python,args:['-B',fileURLToPath(new URL('report_tool.py',import.meta.url)),resolve(repo),mode,scenario==='--member'?'ben':'alice'],env,stderr:'inherit'})
const client=new Client({name:'business-tool-trial',version:'1.0.0'})
try {
  await client.connect(transport)
  const {tools}=await client.listTools()
  assert.deepEqual(tools.map(t=>t.name),['projects_report','projects_read_report'])
  const [create,read]=tools.map(t=>createMcpToolDefinition({}, {
    ...t,name:`mcp__business__${t.name}`,rawName:t.name,
    call:args=>client.callTool({name:t.name,arguments:args},undefined,{timeout:165000})
  }))
  const invoke=async (tool,args)=>JSON.parse((await tool.execute(args,{})).content[0].text)
  if(scenario==='--member') {
    await assert.rejects(invoke(create,{}),/Denied/)
    await assert.rejects(invoke(read,{id:'0'.repeat(32)}),/Denied/)
    console.log('PASS: authenticated test member denied export and retrieval')
  } else if(scenario==='--chat-demo') {
    // Interactive LLM relay. Tool choice is not scripted. No model-supplied output path.
    const rl=createInterface({input:process.stdin,output:process.stdout})
    try {
      console.log(JSON.stringify([create,read].map(({name,description,parameters})=>({name,description,parameters}))))
      for(let turn=0;turn<4;turn++) {
        const line=await rl.question('tool JSON or stop> ',{signal:AbortSignal.timeout(90000)})
        if(line==='stop') break
        assert(line.length<=512)
        const req=JSON.parse(line)
        assert.deepEqual(Object.keys(req).sort(),['arguments','name'])
        const tool=[create,read].find(t=>t.name===req.name)
        assert(tool && req.arguments && typeof req.arguments==='object' && !Array.isArray(req.arguments))
        const result=await invoke(tool,req.arguments)
        if(tool===create) {
          assert.match(result.id,/^[a-f0-9]{32}$/)
          console.log(JSON.stringify({id:result.id,expiresInSeconds:60}))
          continue
        }
        assert.match(result.csv,/^status,count\nplanned,\d{1,4}\nin_progress,\d{1,4}\ndone,\d{1,4}\n$/)
        const dir=resolve('business-demo-'+randomUUID())
        await mkdir(dir,{mode:0o700})
        const file=resolve(dir,'projets-demo.csv')
        await writeFile(file,result.csv,{mode:0o600,flag:'wx'})
        console.log('Synthetic attachment:',file)
        break
      }
    } finally {rl.close()}
  } else {
  for(const key of ['path','command','role','user','workspace','source']) {
    await assert.rejects(invoke(create,{[key]:'unsupported'}),/Denied/)
  }
  const file=await invoke(create,{})
  assert.equal(file.filename,'projects.csv'); assert.equal(file.total,3)
  assert.match(file.id,/^[a-f0-9]{32}$/)
  await assert.rejects(invoke(create,{}),/Denied/)
  await assert.rejects(invoke(read,{id:'0'.repeat(32)}),/Denied/)
  const {csv}=await invoke(read,{id:file.id})
  assert.match(csv,/^status,count\nplanned,\d+\nin_progress,\d+\ndone,1\n$/)
  assert.equal(csv.trim().split('\n').slice(1).reduce((n,s)=>n+Number(s.split(',')[1]),0),3)
  await assert.rejects(invoke(read,{id:file.id}),/Denied/)
  console.log('PASS: native DSH tool adapter, MCP stdio, scoped CSV, invalid arguments and replay denied',mode)
  }
} finally { await client.close() }
