// Exercise the real HTTP order and webhook handlers. Never contact Stripe.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHmac,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {fileURLToPath} from 'node:url'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('test checkout: signed, matching order only; concurrent duplicate delivery is harmless',{timeout:15000},async t=>{
 const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;socket.close();await once(socket,'close')
 const stub=`globalThis.fetch=async (url,options)=>{if(url!=='https://api.stripe.com/v1/checkout/sessions')throw Error();const id='cs_test_'+new URLSearchParams(options.body).get('client_reference_id');return Response.json({id,livemode:false,url:'https://checkout.stripe.com/c/pay/'+id})}`
 const secret='whsec_'+randomUUID(),base=`http://127.0.0.1:${port}`
 const srv=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),fileURLToPath(new URL('server.mjs',import.meta.url))],{env:{PICO_PORT:String(port),PICO_DATA:mkdtempSync(join(tmpdir(),'pico-fixture-')),STRIPE_SECRET_KEY:'sk_test_'+randomUUID(),STRIPE_WEBHOOK_SECRET:secret}})
 t.after(()=>srv.kill());await once(srv.stdout,'data')
 let cookie='',uid
 const api=(path,body={})=>fetch(base+'/api/'+path,{method:'POST',headers:{origin:base,cookie,'content-type':'application/json'},body:JSON.stringify({uid,...body})})
 const reg=await api('register',{name:'Test',email:'pico@example.invalid',password:randomUUID()});cookie=reg.headers.get('set-cookie').split(';')[0];uid=(await reg.json()).uid
 const balance=async()=> (await (await api('me')).json()).balance
 const {url}=await (await api('checkout',{coins:500,cents:1})).json();const id=url.split('/').pop(),order=id.slice(8)
 assert.equal((await api('simulate',{order})).status,403);await fetch(base+'/?checkout=success');assert.equal(await balance(),100)
 function hook(extra={},key=secret){const ts=Math.floor(Date.now()/1000),body=JSON.stringify({id:'evt_'+randomUUID(),type:'checkout.session.completed',livemode:false,data:{object:{object:'checkout.session',id,client_reference_id:order,payment_status:'paid',livemode:false,mode:'payment',currency:'eur',amount_total:499,...extra}}});const sig=createHmac('sha256',key).update(ts+'.'+body).digest('hex');return fetch(base+'/stripe/webhook',{method:'POST',headers:{'stripe-signature':`t=${ts},v1=${sig}`},body})}
 assert.equal((await hook({},'invalid')).status,400);assert.equal((await hook({amount_total:1})).status,409);assert.equal((await hook({id:'cs_test_other'})).status,409);await hook({payment_status:'unpaid'});assert.equal(await balance(),100)
 const results=await Promise.all([hook(),hook(),hook()]);assert(results.every(r=>r.ok));assert.equal(await balance(),600)
})
