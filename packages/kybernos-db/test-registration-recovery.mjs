import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {makeService} from './agent/service.mjs'
import {publishSeam} from './index.js'
import {pathsOf} from './modules/host.mjs'
import {ensureBusiness} from './modules/engine.mjs'
import {installShipped} from './modules/shipped.mjs'
import {makeRules} from './modules/rules.mjs'
import {createRow,updateRow} from './modules/appointments.mjs'
import {crmDoor,readCrmData} from '../kybernos-plugin/crm-store.mjs'
import {spawnSync} from 'node:child_process'
const [mode,home]=process.argv.slice(2)
const ok=r=>{assert(r?.ok,JSON.stringify(r));return r}
function open(home,first,cut){
 const file=join(home,'crm-data.json')
 const service=makeService({dir:join(home,'kybernos-db/dbs')}),paths=pathsOf(service.dir)
 const {db}=ensureBusiness({service,file:paths.business,lang:'en'})
 if(first)for(const id of ['sales','events'])ok(installShipped(service,{id,lang:'en',snapshots:paths.snapshots}))
 const real=crmDoor(file)
 let calls=0
 const stop=()=>{writeFileSync(join(home,'cut'),cut,{flush:true});process.kill(process.pid,'SIGKILL')}
 const rules=makeRules({service,paths,file:join(home,'rules.json'),crm:()=>({...real,plan(x){
  if(++calls===2&&cut==='second')stop()
  if(cut==='before')stop()
  const r=ok(real.plan(x));if(cut==='after')stop();return r
 }})})
 const off=publishSeam(service,undefined,undefined,rules.deals)
 ok(rules.ensure());readCrmData(file)
 const act=(op,x)=>ok(rules.act({app:'events',lang:'en',op,...x},{name:'Test'}))
 const add=(o,v)=>ok(createRow(db,o,v,'person')).record.id
 return {db,act,add,tick:()=>rules.tick(),close:()=>{off();service.close()}}
}
if(mode){
 const w=open(home,true,mode)
 w.tick()
 const event=w.add('event',{title:'Example',date:'2030-01-01',status:'open'})
 const {card}=w.act('read',{text:'When a registration is created, send a message to the customer'})
 assert.deepEqual(card.missing,[]);w.act('create',{card,active:true})
 const spec=w.db.businessRules().find(r=>r.spec.on==='attendee')?.spec
 assert.deepEqual([spec?.ev,spec?.kind],['create','message'],JSON.stringify(spec))
 const other=process.argv[4]==='split'?w.add('event',{title:'Other',date:'2030-01-02',status:'open'}):event
 const ids=['One','Two'].map((title,i)=>{
  const parent=i?other:event
  const contact=w.add('contact',{name:title,kind:'person'})
  return {contact,event:parent,id:w.add('attendee',{title,event:parent,contact,status:'ok',email:title+'@example.invalid'})}
 })
 writeFileSync(join(home,'input'),JSON.stringify({ids,head:w.db.journal({newest:true,limit:1})[0].seq}),{flush:true})
 if(mode==='pending'){w.close();process.exit(0)}
 assert.equal(w.tick(),2);w.close()
}else{
 const changes={replace:'pending',clear:'pending',replaceRetry:'before',clearRetry:'before'}
 const cancellations={eventCancel:'pending',eventCancelRetry:'before'}
 for(const scenario of ['normal','pending','before','after','second','cancel','delete','discard','invalid',...Object.keys(changes),...Object.keys(cancellations)]){
  const dir=mkdtempSync(resolve(tmpdir(),'registration-recovery-'))
  try{runScenario(scenario,dir)}finally{rmSync(dir,{recursive:true,force:true})}
 }
 function runScenario(scenario,dir){
  const cut=cancellations[scenario]??changes[scenario]??({cancel:'before',delete:'before',discard:'after',invalid:'before'})[scenario]??scenario
  const child=spawnSync(process.execPath,[import.meta.filename,cut,dir,cancellations[scenario]?'split':'same'],{cwd:dir,encoding:'utf8',timeout:20000})
  const crash=['before','after','second'].includes(cut)
  assert.deepEqual([child.signal,child.status],crash?['SIGKILL',null]:[null,0],child.stderr)
  const read=f=>readFileSync(join(dir,f),'utf8')
  if(crash)assert.equal(read('cut'),cut)
  const {ids,head}=JSON.parse(read('input')),seq=JSON.parse(read('rules.json')).seq
  if(cut==='pending')assert(seq<head)
  const expected=cancellations[scenario]||changes[scenario]||['cancel','delete','discard','invalid'].includes(scenario)?ids.slice(1):ids
  if(scenario==='invalid'){
   const st=JSON.parse(read('rules.json'));assert.equal(st.pending.length,2)
   delete st.pending[0].record
   writeFileSync(join(dir,'rules.json'),JSON.stringify(st))
  }
  let first
  for(let i=0;i<2;i++){
   const w=open(dir,false,null)
   try{
    if(!i){
     assert.deepEqual(w.db.list('attendee').map(r=>r.id).sort(),ids.map(r=>r.id).sort())
     if(scenario==='cancel')ok(updateRow(w.db,'attendee',ids[0].id,{status:'cancelled'},'person'))
     if(cancellations[scenario])ok(updateRow(w.db,'event',ids[0].event,{status:'cancelled'},'person'))
     if(changes[scenario]){
      const contact=scenario.startsWith('clear')?null:w.add('contact',{name:'Replacement',kind:'person'})
      ok(updateRow(w.db,'attendee',ids[0].id,{contact},'person'))
      assert.equal(w.db.get('attendee',ids[0].id).values.contact??null,contact)
     }
     if(scenario==='delete')ok(w.db.remove('attendee',ids[0].id,'person'))
     if(scenario==='discard')ok(w.db.remove('activity',w.db.list('activity')[0].id,'person'))
    }
    if(cancellations[scenario]){
     assert.equal(w.db.get('attendee',ids[0].id).values.status,'ok')
     assert.deepEqual(ids.map(x=>w.db.get('event',x.event).values.status),['cancelled','open'])
    }
    const previous=readCrmData(join(dir,'crm-data.json')).activities.filter(x=>x.source==='plan_followup')
    if(!i&&scenario!=='discard')assert.equal(previous.length,cut==='normal'?2:['after','second'].includes(cut)?1:0)
    const n=w.tick();if(i)assert.equal(n,0)
    const plans=readCrmData(join(dir,'crm-data.json')).activities.filter(x=>x.source==='plan_followup')
    assert(plans.every(x=>x.direction==='Internal'&&x.status==='planned'))
    const runs=w.act('list').runs;assert(runs.every(r=>r.outcome==='done'))
    assert.deepEqual(w.db.verify().problems,[])
    const state={tasks:plans.map(x=>x.id).sort(),contacts:plans.map(x=>x.contactId).sort(),runs:runs.length}
    if(i)assert.deepEqual(state,first);else first=state
    const rule=w.db.businessRules().find(r=>r.spec.on==='attendee').id
    const actual=w.db.list('rule_run').map(r=>[r.values.rule,r.values.record,r.values.outcome]).sort()
    assert.equal(new Set(state.tasks).size,expected.length)
    assert.deepEqual(state.contacts,expected.map(x=>x.contact).sort())
    assert.deepEqual(actual,expected.map(x=>[rule,x.id,'done']).sort())
    for(const a of previous)assert(plans.some(b=>a.id===b.id&&a.contactId===b.contactId))
    assert.deepEqual(JSON.parse(read('rules.json')).pending,[])
   }finally{w.close()}
  }
  console.log(scenario,'tasks='+first.tasks.length,'runs='+first.runs,'reopenings=2 PASS')
 }
}
