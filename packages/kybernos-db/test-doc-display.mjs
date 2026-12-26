import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source = name => readFileSync(new URL('./screens/'+name,import.meta.url),'utf8')
const app = source('app.js')
const {show,cell} = vm.runInNewContext(['const PARTS = {}',app.match(/^const h = .*$/m)[0],source('display.js'),app.match(/^function cell\(.*$/m)[0],'({show:docDisplay,cell})'].join('\n'))
test('ALM percentages and CRM numeric displays share one renderer without altering the row',()=>{
  const row=Object.freeze({score:0}), f={n:'score'}, d={displays:{score:value=>({kind:'Progress',value})}}
  assert.equal(cell(d,row,f),cell({},row,{...f,t:'Percent'}))
  assert.match(cell(d,row,f),/>0%</)
  assert.equal(cell(d,row,{...f,secret:true}),'0')
  for(const x of [null,undefined,'',false,NaN,Infinity,-1,101]) assert.equal(show('Progress',x),'—')
})
test('identities keep initials and reject markup and remote images',()=>{
  assert.match(show('Avatar','Alice Bell',{photo:'https://invalid/'}),/>AB</)
  assert.match(show('Avatar','A',{photo:'data:image/jpeg;base64,QQ==',record:true}),/width:64px/)
  assert.doesNotMatch(show('Logo','< A',{path:'M0 0" onclick="'}),/onclick|<svg|><A/)
  assert.match(show('Logo','A',{path:'M0 0L1 1Z'}),/<svg/)
})
test('temperature labels are escaped and colors are closed',()=>{
  assert.match(show('Temperature','<hot>',{level:'hot'}),/red.*&lt;hot&gt;/)
  assert.equal(show('Temperature','Unknown',{level:'constructor'}),'Unknown')
})
test('sparklines and trends distinguish flat, decreasing, increasing and unknown',()=>{
  for(const a of [[],[1],[1,null],[1,Infinity],Array(257).fill(1)]) assert.equal(show('Sparkline',a),'—')
  assert.match(show('Sparkline',[1,1]),/2.00,16 56.00,16/)
  assert.equal(show('Trend',1),'—')
  for(const [x,expected] of [[0,'−1'],[1,'→ 0'],[2,'+1']]) assert.ok(show('Trend',x,{previous:1}).includes(expected))
})
test('every page that draws cells loads the displays before app.js',()=>{
  for(const page of ['index.html','rights.html']) {
    const scripts=[...source(page).matchAll(/<script src="([^"]+)"/g)].map(m=>m[1])
    assert.ok(scripts.includes('display.js') && scripts.indexOf('display.js')<scripts.indexOf('app.js'),page)
  }
})
