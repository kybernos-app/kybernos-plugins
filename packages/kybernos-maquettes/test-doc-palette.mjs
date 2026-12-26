import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

test('palette is opt-in, frame-bound, color-only, reversible and detached on cleanup',()=>{
  const source = readFileSync(new URL('./client.js', import.meta.url),'utf8')
  const handlers = {}, sent = [], child = {postMessage:m=>sent.push(m)}
  let original = false, accent = '#123456', update
  const window = {
    addEventListener:(k,fn)=>{handlers[k]=fn}, removeEventListener:k=>{delete handlers[k]},
    getComputedStyle:()=>({getPropertyValue:k=>k.endsWith('brand-primary') ? accent : 'url(invalid)'})
  }
  const watch = vm.runInNewContext(source.slice(source.indexOf('const watchPalette ='),source.indexOf('const setOriginal =',source.indexOf('const watchPalette ='))) + ';watchPalette',{
    window,document:{head:{}},original:()=>original,
    MutationObserver:class {constructor(fn){update=fn} observe(){} disconnect(){update=null}}
  })
  const stop = watch({current:{contentWindow:child}},false)
  const ask = source=>handlers.message({source,data:{type:'ky-palette-request'}})
  ask({});update();assert.equal(sent.length,1);assert.equal(sent[0].type,'ky-palette-ready')
  ask(child);assert.deepEqual({...sent.at(-1).colors},{'brand-primary':accent})
  accent='#abcdef';update();assert.equal(sent.at(-1).colors['brand-primary'],accent)
  original=true;handlers['kbmq-colours']();assert.deepEqual(Object.keys(sent.at(-1).colors),[])
  stop();assert.equal(update,null);assert.deepEqual(handlers,{})
})
