import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const home=mkdtempSync(join(tmpdir(),'cld54-'))
process.env.HOME=process.env.DSH_HOME=home
process.env.KYBERNOS_CLOUD_STATE=join(home,'fixture.json')
const mod=await import('./index.js')
assert.equal(mod.stateFile(),join(home,'fixture.json'))
const logout=mod.ROUTES.find(r=>r.path==='/kybernos-cloud/disconnect')
assert(logout.confirm&&logout.session&&logout.guarded)
for(const variant of ['normal','late after logout','late after reconnect','late error','late kyber'])test(variant,{timeout:4000},async t=>{
 const a={token:'fixture-A',account:{id:1}},b={token:'fixture-B',account:{id:2}}
 for(const s of [a,b])s.workspaces=[{id:'ws-'+s.account.id,personal:true},{id:'group-'+s.account.id,personal:false}]
 const set=s=>writeFileSync(mod.stateFile(),JSON.stringify(s))
 const gate=Promise.withResolvers(),started=Promise.withResolvers()
 let delay=false,revokes=0,reads=0,unexpected=0
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const path=new URL(url).pathname
  if(path==='/v1/session'&&options.method==='DELETE'){revokes++;return new Response(null,{status:204})}
  if(path!=='/v1/memories'){unexpected++;throw Error('unexpected fixture request')}
  const auth=new Headers(options.headers).get('authorization')
  const id=auth==='Bearer fixture-A'?1:auth==='Bearer fixture-B'?2:0
  if(!id){unexpected++;throw Error('unknown fixture')}
  reads++
  if(delay&&id===1&&(variant!=='late kyber'||new URL(url).searchParams.get('scope')==='kyber')){
   started.resolve();await gate.promise
   if(variant==='late error')return Response.json({},{status:403})
  }
  return Response.json({memories:[{id,scope:'account',content:'SENTINEL'+id,kind:'fact',pinned:true}]})
 })
 mod.emptyMemoryCache();set(a);await mod.refreshMemoryCache(a,true)
 assert.match(mod.renderMemoryPrompt(a),/SENTINEL1/)
 delay=variant!=='normal'
 if(variant==='late kyber')a.kyberMap={first:'one',second:'two'}
 const pending=delay?mod.refreshMemoryCache(a,true):null
 if(delay)await started.promise
 const reply=await logout.run();assert.equal(reply.revoked,true);assert.equal(revokes,1)
 assert(!existsSync(mod.stateFile()));assert.equal(mod.memoryCache.account.length,0)
 if(variant!=='late after logout'){
  set(b);await mod.refreshMemoryCache(b,true);assert.match(mod.renderMemoryPrompt(b),/SENTINEL2/)
 }
 gate.resolve();await pending
 assert.equal(unexpected,0);assert.equal(reads,variant==='late kyber'?4:variant==='normal'||variant==='late after logout'?2:3)
 assert.equal(mod.memoryCache.error,null);assert.deepEqual(mod.memoryCache.kyber,{})
 if(variant==='late after logout')assert.equal(mod.memoryCache.account.length,0)
 else {assert.doesNotMatch(mod.renderMemoryPrompt(b),/SENTINEL1/);assert.match(mod.renderMemoryPrompt(b),/SENTINEL2/)}
})
