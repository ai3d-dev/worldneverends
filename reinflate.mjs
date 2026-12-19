// Run from a public worldneverends checkout. Execute trusted kit code only.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {unpack,worldPath,basicFiles,filenames,limit} from './recipe.mjs'
import {buildMesh} from './engine/mesh.js'
import {checkForms,programBudget,placementBudget} from './engine/budgets.js'
import {variation} from './engine/variants.js'
import {validatePipe} from './engine/policy.js'
import {exportMesh} from 'sculta-3d'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{maxBuffer:limit})
const wasmSha256=sha(readFileSync(new URL(import.meta.resolve('sculta-3d/wasm'))))
assert.equal(wasmSha256,'480b64e43733e04c195a6591792a0e42acb9086bc082c122cec5c95818f7b7f9')

// Decode the packed, indexed triangle primitives emitted by this pinned exporter.
function decode(bytes){
  const glb=Buffer.from(bytes)
  assert.equal(glb.toString('ascii',0,4),'glTF')
  assert.equal(glb.readUInt32LE(4),2)
  assert.equal(glb.readUInt32LE(8),glb.length)
  const end=20+glb.readUInt32LE(12)
  const doc=JSON.parse(glb.toString('utf8',20,end))
  assert.equal(glb.readUInt32LE(end+4),0x004e4942)
  const bin=glb.subarray(end+8)
  function channel(i){
    const a=doc.accessors[i],v=doc.bufferViews[a.bufferView]
    const ArrayType={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
    const size={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type]
    assert(ArrayType&&size&&v.buffer===0&&!a.sparse)
    const width=size*ArrayType.BYTES_PER_ELEMENT
    assert(!v.byteStride||v.byteStride===width)
    const offset=(a.byteOffset??0)+(v.byteOffset??0)
    assert(offset+width*a.count<=bin.length)
    return new ArrayType(bin.buffer,bin.byteOffset+offset,size*a.count)
  }
  return doc.meshes.flatMap(m=>m.primitives.map(p=>{
    assert.equal(p.mode??4,4)
    const attrs=Object.fromEntries(Object.entries(p.attributes).map(([name,i])=>[name,channel(i)]))
    return {name:m.name,position:attrs.POSITION,normal:attrs.NORMAL,index:channel(p.indices),channels:attrs}
  }))
}
function inspect(part){
  const {name,position,normal,index,edges,faceMaterials}=part
  const vertices=position.length/3, triangles=index.length/3
  assert(vertices>0&&Number.isInteger(vertices)&&Number.isInteger(triangles),name)
  assert(normal.length===position.length&&normal.every(Number.isFinite)&&position.every(Number.isFinite),name)
  const valid=i=>Number.isSafeInteger(i)&&i>=0&&i<vertices
  assert(index.every(valid)&&(!edges||edges.length%2===0&&edges.every(valid)),name)
  for(const array of Object.values(part.channels??{}))assert(array.every(Number.isFinite))
  for(const {size,array} of Object.values(part.attributes??{}))assert(array.length===size*vertices&&array.every(Number.isFinite))
  if(faceMaterials)assert.equal(faceMaterials.length,triangles)
  const digest=createHash('sha256')
  for(const array of [position,normal,index,edges,faceMaterials,part.uv,part.color,...Object.values(part.channels??{}),
      ...Object.values(part.attributes??{}).map(a=>a.array)])if(array)digest.update(array)
  return {name,vertices,triangles,edges:(edges?.length??0)/2,geometrySha256:digest.digest('hex')}
}

// Each version is built separately. Only the reviewed Pipe inputs are shared.
function reconstruct(recipe,inputs){
  const charge=programBudget()
  const programs=Object.entries(recipe.programs??{}).map(([name,source])=>{
    const mesh=buildMesh(source,{seed:recipe.seed,inputs})
    charge(mesh)
    return {name,...mesh}
  })
  const parts=new Map([...inputs,...programs].map(p=>[p.name,p]))
  for(const [name,material] of recipe.objects){
    assert(parts.has(name)&&Object.hasOwn(recipe.materials,material))
  }
  for(const p of programs)if(p.faceMaterials)assert(p.faceMaterials.every(i=>i<(recipe.slots?.[p.name]?.length??1)))
  const summary={instances:recipe.objects.length,...placementBudget(recipe,parts),programs:programs.map(inspect)}
  return {parts,summary}
}

export async function reinflate(rev,coord){
  assert.match(rev??'',/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/,'Supply full commit SHA and x,y')
  assert.equal(git('cat-file','-t',rev).toString().trim(),'commit')
  const root=rev+':'+worldPath(coord)
  const entries=git('ls-tree','-z',root).toString().split('\0').filter(Boolean)
  const files=entries.map(entry=>{
    assert.match(entry,/^100644 blob [0-9a-f]+\t[^/]+$/)
    return entry.split('\t')[1]
  })
  assert.deepEqual(files,files.includes('scene.pipe')?filenames:basicFiles)
  const blobs=Object.fromEntries(files.map(f=>[f,git('show',root+'/'+f)]))
  const recipe=await unpack(coord,blobs['world.json'],blobs['forms.pipe'],blobs['scene.pipe'])
  const forms=recipe.sources['forms.pipe']
  const formGLB=await exportMesh(forms,'glb',{scene:true})
  const inputs=decode(formGLB)
  checkForms(inputs,formGLB.byteLength)
  assert.deepEqual(inputs.map(p=>p.name).sort(),validatePipe(forms).sort())
  const {parts,summary}=reconstruct(recipe,inputs)
  const variants=Object.fromEntries(Object.entries(recipe.variants??{}).map(([id,{label}])=>{
    const version=variation(recipe,id)
    return [id,{label,...reconstruct(version,inputs).summary}]
  }))
  const sceneGLB=blobs['scene.pipe']?await exportMesh(recipe.sources['scene.pipe'],'glb',{scene:true}):undefined
  const report={rev,coord,title:recipe.title,wasmSha256,
    files:Object.fromEntries(files.map(f=>[f,sha(blobs[f])])),formsGlbSha256:sha(formGLB),
    forms:inputs.map(inspect),...summary,
    ...(recipe.variants?{variants}:{}),
    ...(sceneGLB?{sceneGlbSha256:sha(sceneGLB),scene:decode(sceneGLB).map(inspect)}:{})}
  return {recipe,parts,formGLB,sceneGLB,report}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {report}=await reinflate(...process.argv.slice(2))
  console.log(JSON.stringify(report,null,2))
}
