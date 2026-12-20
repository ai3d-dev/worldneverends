import test from 'node:test'
import assert from 'node:assert/strict'
import {checkForms,placementBudget,programBudget} from './engine/budgets.js'
import {presets} from './engine/styles.js'

// Only lengths are consumed by accounting. Avoid building huge test buffers.
const part=({triangles=0,vertices=0,edges=0,fuel=0,bytes=0}={})=>({
  position:{length:3*vertices},index:{length:3*triangles},fuel,
  ...(edges?{edges:{length:2*edges}}:{}),
  attributes:{weight:{array:{byteLength:bytes}}}
})
const repeated=(n,material='red')=>Array.from({length:n},()=>['tile',material])
const measure=(mesh,objects,extra={})=>placementBudget({
  objects,materials:{red:'#ff0000',blue:'#0000ff'},...extra
},new Map([['tile',part(mesh)]]))

test('combined mesh work, vertices, triangles, edges and output bytes are bounded per build',()=>{
  for(const [field,max,label] of [
    ['fuel',12000000,/work/],['vertices',250000,/vertices/],['triangles',320000,/triangles/],
    ['edges',120000,/edges/],['bytes',24*1024*1024,/bytes/]
  ]){
    const charge=programBudget()
    for(let i=0;i<4;i++)charge(part({[field]:max/4}))
    assert.throws(()=>charge(part({[field]:1})),label)
  }
  const maximum={...part({triangles:200000}),normal:{byteLength:16*1024*1024}}
  checkForms([maximum])
  assert.throws(()=>checkForms([maximum,{...part(),color:{byteLength:1}}]),/Form buffer bytes/)
  assert.throws(()=>checkForms([part({triangles:199999}),part({triangles:2})]),/Pipe triangles/)
})

test('each version can exceed the authoring target up to the placement limit',()=>{
  const recipe={objects:[...repeated(10),['detail','red']]}
  const cost=(tile,detail)=>placementBudget(recipe,new Map([
    ['tile',part({triangles:tile})],['detail',part({triangles:detail})]
  ])).geometryCost
  assert.equal(cost(140000,634),1400634)
  assert.equal(cost(179999,10),1800000)
  assert.throws(()=>cost(180000,1),/Placement geometry exceeds 1800000/)
})

test('all placed triangles, edges, unindexed vertices and drawing groups count',()=>{
  assert.equal(measure({triangles:139999,edges:1},repeated(10)).geometryCost,1400000)
  assert.equal(measure({triangles:140000,edges:1},repeated(10)).geometryCost,1400010)
  assert.equal(measure({triangles:179999,edges:1},repeated(10)).geometryCost,1800000)
  assert.throws(()=>measure({triangles:180000,edges:1},repeated(10)),/Placement geometry/)
  assert.equal(measure({vertices:100000},repeated(15)).geometryCost,1500000)
  assert.equal(measure({vertices:100000},repeated(18)).geometryCost,1800000)
  assert.throws(()=>measure({vertices:100000},repeated(19)),/Placement geometry/)
  const groups=Array.from({length:320},(_,i)=>['tile','m'+i])
  assert.equal(measure({triangles:1},groups).drawGroups,320)
  assert.throws(()=>measure({triangles:1},[...groups,...repeated(1)]),/Drawing groups/)
})

test('line and point limits follow authored finishes even when a style removes them',()=>{
  const objects=[...repeated(97),...repeated(96,'blue')]
  const surfaces={red:{kind:'stone'},blue:{kind:'masonry'}}
  for(const mesh of [{triangles:1,edges:1},{vertices:2,edges:1},{vertices:3}]){
    for(const [preset,{palette}] of Object.entries(presets)){
      const style={preset,palette}
      measure(mesh,objects.slice(0,192),{style})
      assert.throws(()=>measure(mesh,objects,{style}),/Line or point/)
      assert.throws(()=>measure(mesh,repeated(193),{style,surfaces}),/Line or point/)
      assert.equal(measure(mesh,objects,{style,surfaces}).drawGroups,2)
    }
  }
})

test('default bodies share batches and skin vertices count for each placement',()=>{
  const characters=[{}, {hair:'bun',outfit:'tee',accessories:['scarf','glasses','backpack']}]
  const body=measure({triangles:1},repeated(1),{characters})
  assert.equal(body.geometryCost,1+10736+11024-160+1008+1120)
  assert.equal(body.drawGroups,13)
  const skin={characters:[{skins:[{object:0},{object:1}]}]}
  assert.deepEqual(measure({triangles:1,vertices:32768},repeated(2),skin),
    {instanceTriangles:2,geometryCost:2,drawGroups:2})
  assert.throws(()=>measure({triangles:1,vertices:32769},repeated(2),skin),/skin vertices/)
  assert.throws(()=>measure({vertices:3},repeated(2),skin),/indexed triangles/)
})
