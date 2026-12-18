import test from 'node:test'
import assert from 'node:assert/strict'
import {engine,normalize} from './engine.mjs'
const sample=id=>({id,at:1,points:[{t:1,v:0}]})
test('cross-source cancellation and pause',async()=>{let resolve,signal;const seen=[];const hub=engine({a:{read:s=>{signal=s;return new Promise(cb=>resolve=cb)}},b:{read:()=>sample('b'),delay:5000}},x=>seen.push(x.id));hub.start('a');hub.start('b');assert(signal.aborted);resolve(sample('a'));await new Promise(setImmediate);hub.stop();assert.deepEqual(seen,['b']);assert.throws(()=>hub.start('other'))})
test('reject unordered points, nonfinite numbers and invalid bars',()=>{for(const points of [[{t:2,v:1},{t:1,v:1}],[{t:1,v:Infinity}],[]])assert.throws(()=>normalize({...sample('a'),points},'a'));assert.throws(()=>normalize({...sample('fx'),bid:1,ask:2},'fx'))})
