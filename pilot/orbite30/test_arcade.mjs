// Local integration only, with synthetic accounts and no third-party requests.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {scoreboard} from './v3/scores.mjs'
const codes={orbite:'O30-1-1-A4C9D231-0000002A',puzzle:'PUZZLE-1-69F1CADD-2-0000002A',fusion:'FUSION-1-446294B4-2-0000002A',arcade:'ARCADE-1-8CD652CF-2-0000002A'}
test('rank limits, replay codes and tie handling',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE players(id TEXT PRIMARY KEY,name TEXT,skin INTEGER,progress TEXT)');const rank=scoreboard(db)
 for(let i=1;i<=12;i++){
  const uid=String(i);db.prepare('INSERT INTO players VALUES(?,?,?,?)').run(uid,uid,0,'{"won":[]}');rank.save(uid,'orbite',i,codes.orbite);rank.save(uid,'orbite',i,codes.orbite.replace('2A','00'));rank.save(uid,'puzzle',i,codes.puzzle)
 }
 assert.equal(rank.list('orbite').length,10);assert.equal(rank.list('orbite')[0].name,'12');assert.equal(rank.list('orbite')[0].code,codes.orbite);assert.equal(rank.list('puzzle')[0].name,'1');db.close()
})
test('one identity, independent game records, isolated from currency and account data', {timeout:20000},async t=>{
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;probe.close();await once(probe,'close')
 const origin=`http://127.0.0.1:${port}`
 const srv=spawn(process.execPath,[fileURLToPath(new URL('./arcade.mjs',import.meta.url))],{env:{PICO_PORT:String(port),PICO_DATA:mkdtempSync(join(tmpdir(),'arc-fixtures-')),STRIPE_SECRET_KEY:'disabled',STRIPE_WEBHOOK_SECRET:'disabled'}})
 t.after(()=>srv.kill());await once(srv.stdout,'data')
 const post=(path,b={},cookie='')=>fetch(origin+'/api/'+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(b)})
 async function register(name){const r=await post('register',{name,email:name+'@example.invalid',password:randomUUID()});assert(r.ok);const data=await r.json();assert.equal(data.balance,100);assert.equal(data.mode,'demo');return {cookie:r.headers.get('set-cookie').split(';')[0],uid:data.uid}}
 const alice=await register('Aster'),bob=await register('Aurore')
 const auth=(u,path,b={})=>post(path,{uid:u.uid,...b},u.cookie)
 const ranks=async game=>(await (await post('ranks',{game})).json()).rows
 assert.equal((await post('score',{game:'orbite',code:codes.orbite,score:1})).status,401)
 assert.equal((await auth(alice,'score',{uid:bob.uid,game:'orbite',code:codes.orbite,score:3})).status,401)
 assert.equal((await auth(alice,'skin',{skin:1})).status,200)
 for(const [game,code] of Object.entries(codes)){
  const view=await fetch(origin+'/games/'+game);assert(view.ok);assert.equal(view.headers.get('x-frame-options'),'SAMEORIGIN');const html=await view.text();assert(html.includes('arcade-ready')&&!html.includes('__arcadeTest'))
  for(const [u,score] of [[alice,5],[bob,3],[alice,7]])assert.equal((await auth(u,'score',{game,code,score,balance:5000})).status,200)
  const rows=await ranks(game);assert.equal(rows.length,2);assert.equal(rows[0].name,game==='puzzle'?'Aurore':'Aster');assert.deepEqual(rows.find(r=>r.name==='Aster'),{name:'Aster',skin:1,score:game==='puzzle'?5:7,code})
 }
 for(const [game,score,code] of [['pico',5,''],['bad',9,''],['orbite',-1,codes.orbite],['arcade',4,codes.fusion],['puzzle',0,codes.puzzle]])assert.equal((await auth(alice,'score',{game,score,code})).status,400)
 assert.equal((await auth(alice,'progress',{won:[0],items:[],coins:[]})).status,200);assert.equal((await ranks('pico'))[0].score,1)
 const me=await (await auth(alice,'me')).json();assert.equal(me.balance,40);assert.equal(me.history.length,2);assert.equal((await (await auth(bob,'me')).json()).balance,100)
 assert.equal((await fetch(origin+'/games/unlisted')).ok,false);assert.equal((await post('ranks',{game:'unlisted'})).status,400)
})
