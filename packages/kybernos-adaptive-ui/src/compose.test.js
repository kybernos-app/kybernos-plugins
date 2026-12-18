import test from 'node:test'
import assert from 'node:assert/strict'
import {arrange} from './compose.js'
test('composition by goal, nested charts, stable source and no data edits',()=>{
 const items=['Table','Kanban','Metric','Container'].map((type,at)=>({at,card:{body:[{type,view:'map',items:[{type:'Chart'}]}]}}))
 for(const [lens,index] of Object.entries({overview:2,analysis:3,plan:1,field:0})){
  const result=arrange(items,lens);assert.equal(result[0],items[index]);assert.equal(result.length,4)
 }
 assert.deepEqual(items.map(i=>i.at),[0,1,2,3]);assert.equal(arrange(items,'constructor'),items)
})
