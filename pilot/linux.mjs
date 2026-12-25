// Run only inside the disposable offline test container. File probes use invented markers exclusively.
import {spawn, spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync, mkdirSync, chownSync, writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

assert.equal(process.platform,'linux')
assert.equal(process.getuid(),0)
assert.equal(import.meta.url,'file:///runtime/probe.mjs')
process.setgroups([])
const homes=[21001,21002].map((uid,i)=>{
  const home='/tmp/worker-'+uid
  mkdirSync(home,{mode:0o700})
  chownSync(home,uid,uid)
  writeFileSync(home+'/marker',String(uid),{mode:0o600})
  chownSync(home+'/marker',uid,uid)
  return {uid,gid:uid,cwd:home,env:{HOME:home,DSH_HOME:home+'/state',TMPDIR:home,PATH:'/usr/local/bin:/usr/bin:/bin',CI:'1',NO_COLOR:'1'},port:44100+i}
})
const binding = spawnSync(process.execPath,['-e', `
 const file='/runtime/node_modules/node-addon-require-builtin-linux-'+process.arch+'-gnu/prebuilt/linux-'+process.arch+'-gnu-napi-v9.node';
 try {require(file);console.log('Native runtime loaded')} catch(e) {console.error(e.message);process.exit(1)}
`],{...homes[0],stdio:'inherit'})
assert.equal(binding.status,0)
function probe(me,other){
  const p=spawnSync(process.execPath,['-e',`
    const fs=require('node:fs'),assert=require('node:assert/strict');
    assert.equal(process.getuid(),Number(fs.readFileSync('marker','utf8')));
    assert(!process.getgroups().includes(0));
    assert(/^CapEff:\\s+0+$/m.test(fs.readFileSync('/proc/self/status','utf8')));
    const target=process.argv[1];
    for (const op of [()=>fs.readFileSync(target),()=>fs.writeFileSync(target,'no')])assert.throws(op,{code:'EACCES'});
  `,other.cwd+'/marker'],{...me,stdio:'inherit'})
  assert.equal(p.status,0)
}
async function start(opts){
  const child=spawn(process.execPath,['/runtime/node_modules/@deepseek-ai/dsh/lib/bin.js','web','--no-open','--host','127.0.0.1','--port',String(opts.port)],{...opts,stdio:['ignore','pipe','pipe']})
  const base='http://127.0.0.1:'+opts.port
  let diag=''
  child.stderr.on('data',d=>{diag=(diag+d).slice(0,16000)})
  const ready='dsh web: '+base+'/?token='
  for await (const line of createInterface({input:child.stdout})) {
    if(!line.startsWith(ready)) continue
    const r=await fetch(line.slice(9),{redirect:'manual'})
    assert.equal(r.status,303)
    const cookie=r.headers.get('set-cookie').split(';')[0]
    const status=readFileSync(`/proc/${child.pid}/status`,'utf8')
    assert.equal(Number(status.match(/^Uid:\s+(\d+)/m)[1]),opts.uid)
    assert(/^CapEff:\s+0+$/m.test(status))
    return {base,cookie,child}
  }
  throw Error('DSH startup failed: '+diag.split('\n').filter(l=>/Error:|message:|failed|binding|GLIBC/.test(l)).slice(0,10).join('\n').replace(/https?:\S+|[\w=]{30,}/g,'…'))
}
async function call({base,cookie},action){
  const args=action==='create'?{request:{}}:{_request:{}}
  const r=await fetch(base+'/api/session/'+action,{method:'POST',headers:{cookie,origin:base,'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId:randomUUID(),method:'session/'+action,payload:{args}})})
  assert.equal(r.status,200)
  const {result}=await r.json()
  assert.equal(result.ok,true)
  return result.value
}
let ids
for(const phase of ['initial','restart']){
  const workers=await Promise.all(homes.map(start))
  try{
    probe(homes[0],homes[1]);probe(homes[1],homes[0])
    if(!ids)ids=await Promise.all(workers.map(async w=>(await call(w,'create')).sessionId))
    assert(ids.every(id=>id?.startsWith('session-')) && ids[0]!==ids[1])
    for(const [i,w] of workers.entries()){
      const history=JSON.stringify(await call(w,'list'))
      assert(history.includes(ids[i])&&!history.includes(ids[1-i]))
      assert.equal((await fetch(w.base,{headers:{cookie:w.cookie}})).status,200)
      assert.equal((await fetch(w.base,{headers:{cookie:workers[1-i].cookie}})).status,401)
    }
    console.log('PASS',phase,process.arch,'two non-root DSH processes, distinct UIDs, no effective capabilities, cross-files denied, isolated web sessions and histories')
  }finally{
    await Promise.all(workers.map(async ({child})=>{const done=once(child,'exit');child.kill('SIGTERM');await done}))
  }
}
