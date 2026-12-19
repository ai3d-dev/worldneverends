import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildMesh,checkMesh} from './mesh.js'

const docs=readFileSync(new URL('../MESH.md',import.meta.url),'utf8')
const [canopy,twist]=[...docs.matchAll(/```mesh\n([\s\S]*?)```/g)].map(m=>m[1])
const part={name:'box',position:Float32Array.of(0,0,0,1,1,0,0,1,0),index:Uint32Array.of(0,1,2)}
test('canopy executes as documented with seeded deformation, topology and attributes',()=>{
  const a=buildMesh(canopy,{seed:42})
  assert.equal(a.position.length,637*3)
  assert.equal(a.index.length,1152*3)
  assert.equal(a.edges.length,48*2)
  assert.equal(a.attributes.weave.size,2)
  assert.deepEqual(a.attributes.weave.array,a.uv)
  assert.equal(a.color.length,a.position.length)
  assert.ok(a.normal.every(Number.isFinite))
  assert.ok(a.normal[1]>0)
  assert.deepEqual(a,buildMesh(canopy,{seed:42}))
  assert.notDeepEqual(a.position,buildMesh(canopy,{seed:43}).position)
})
test('read-only WNE Forms part inputs and computed output topology',()=>{
  assert.deepEqual(checkMesh(twist),{inputs:['box']})
  const a=buildMesh(twist,{inputs:[part]})
  assert.equal(a.position[3],Math.fround(Math.cos(1.2)))
  assert.equal(part.position[3],1)
  assert.deepEqual(a.index,part.index)
  assert.throws(()=>buildMesh(twist),/unknown input/)
  assert.throws(()=>buildMesh('vertex(px(box,3),0,0);',{inputs:[part]}),/range/)
})
test('functions, local scope, scratch, mutation, short circuit and forward references',()=>{
  const a=buildMesh(`
    array xy[6];
    fn set(i,x,y) { xy[i*2]=x; xy[i*2+1]=y; }
    fn signum(x) { if(x<0) {return -1;} else {return 1;} }
    set(0,0,0);set(1,1,0);set(2,0,1);
    tri(0,1,2);
    for i in 0..3 {
      let x=xy[i*2];
      let y=xy[i*2+1];
      if(!i || 1/i>0) {vertex(x,y,signum(i-1));normal(0,0,2);}
    }`)
  assert.deepEqual([...a.position],[0,0,-1,1,0,1,0,1,1])
  assert.deepEqual([...a.normal],[0,0,1,0,0,1,0,0,1])
})
test('no access to browser, host, arbitrary code, dynamic properties or recursion',()=>{
  for(const src of [
    'fetch("https://example.invalid");','let x=window.location;','eval(0);','let x=constructor(1);',
    'fn f(x){return f(x);} f(1);','while(1){}','let x=0; x.y=1;',
    'for i in 0..10 {i=0;}','attr(__proto__,0);','attr(position,0);',
    'fn f(x){return x;} f(1,2);','let x=1; let x=2;','let x=1e309;',
    'let x='+'('.repeat(100)+'0'+')'.repeat(100)+';',';'.repeat(33000),' '.repeat(131073)
  ])assert.throws(()=>checkMesh(src),/Mesh/)
})
test('bounds, malformed attributes and excessive computation fail without poisoning later builds',()=>{
  for(const src of [
    'vertex(0,0,0); tri(0,1,2);','vertex(sqrt(-1),0,0);','vertex(10001,0,0);',
    'vertex(0,0,0); normal(0,0,0);','vertex(0,0,0);uv(1,1);vertex(1,1,1);',
    'array a[65536]; array b[1];','array a[1]; a[1]=0;',
    'for i in 0..100001 {vertex(0,0,0);}','for i in 0..100001 {edge(0,0);}',
    'for i in 0..90001 {quad(0,0,0,0);}','for i in 0..10000 {for j in 0..10000 {}}',
    'vertex(0,0,0);attr(a,1,1,1,1);attr(b,1,1,1,1);attr(c,1);'
  ])assert.throws(()=>buildMesh(src),/Mesh/)
  assert.equal(buildMesh('vertex(0,0,0);').position.length,3)
})
test('arbitrary indexed pyramid with alternating face slots, including quad and default',()=>{
  const src=`
    vertex(-1,0,-1);vertex(2,0,-1);vertex(.3,2,-.1);
    vertex(1,0,1);vertex(-1,0,1);
    tri(0,2,1);
    material(15);tri(1,2,3);
    material(1);tri(3,2,4);
    material(15);tri(4,2,0);
    material(2);quad(0,1,3,4);`
  const a=buildMesh(src)
  assert.deepEqual(a.faceMaterials,Uint8Array.of(0,15,1,15,2,2))
  assert.deepEqual([...a.index],[0,2,1,1,2,3,3,2,4,4,2,0,0,1,3,0,3,4])
  assert.equal(buildMesh('vertex(0,0,0);').faceMaterials,undefined)
  for(const v of [-1,16,.5])assert.throws(()=>buildMesh('material('+v+');vertex(0,0,0);'),/range/)
})
