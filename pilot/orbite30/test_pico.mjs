// Exercise the real shop handlers without a browser or saved user data.
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
const source=readFileSync(new URL('./Pico.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0]
function el(){return {children:[],getContext(){return {setTransform(){}}},append(a){this.children.push(a)},replaceChildren(){this.children=[]},showModal(){},close(){},blur(){}}}
const elements={},document={createElement:el,getElementById:id=>elements[id]??=el(),addEventListener(){}}
const memory=new Map()
const localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)}
const env={localStorage,document,window:{addEventListener(){}},addEventListener(){},requestAnimationFrame(){},matchMedia:()=>({matches:false}),assert,console}
runInNewContext(source+`
const buy=i=>$('content').children[i+1].children[1].onclick()
assert.equal(save.bank,100)
$('shop').onclick()
const setter=localStorage.setItem
localStorage.setItem=()=>{throw Error('quota')};buy(1);assert.equal(save.bank,100);assert.equal(has(1),false)
localStorage.setItem=setter;buy(0);assert.equal(save.bank,25);assert(has(0));buy(0);buy(2);assert.equal(save.bank,25)
assert.equal(JSON.parse(localStorage.getItem(key)).bank,25)
closePanel();begin(0);down('jump');step(.008);step(.008);down('jump');step(.008);assert(!extra);assert(p.vy<0)
// Test collision and persistence independently from the preceding double jump.
function collect(){begin(0);p.x=coins[0].x;p.y=coins[0].y+23;step(.008)}
const before=save.bank;collect();assert.equal(save.bank,before+2)
const once=save.bank;collect();assert.equal(save.bank,once)
for(let i=0;i<3;i++)hurt();assert.equal(previous,'lost');assert.equal(save.bank,once)
console.log('PASS: rollback, balance, repeat and unaffordable purchases, persistence, jump, collection, no duplicate, loss')
`,env)
for(const idx of [1,2,3]){
  memory.clear()
  runInNewContext(source+`\n$('shop').onclick();$('content').children[${idx+1}].children[1].onclick();assert(has(${idx}));assert.equal(save.bank,100-goods[${idx}][2]);closePanel();begin(0);assert.equal(hp,${idx===2?4:3});console.log('PASS',goods[${idx}][0])`,{...env})
}
